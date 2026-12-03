"""Blind review: packets, review forms and ``bench compare``.

These tools are built in 0.5-B and used for real only in 0.5-C, after the
owner approves it. In 0.5-B they run once in the dry run on synthetic items
(owner decision B10).

1. ``bench packet`` writes, inside the store, a blind packet (questions only:
   no key, solution, author or difficulty), a key sheet the reviewer opens
   only after answering, and a blank form.
2. The reviewer fills in the form: the blind answer and time first, then the
   checklist, decision and reason code after opening the key sheet.
3. ``bench compare`` scores every blind answer against the key with the 0.5-A
   scorers and decides each item's next step: ready to freeze, adjudication,
   revise (a new version), rejected, or incomplete.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.bench.check import INACTIVE, Placed
from eie_eval.bench.findings import BenchReport, Finding, error, now_utc, warning
from eie_eval.bench.textnorm import content_hash
from eie_eval.hashing import sha256_text
from eie_eval.prompting import answer_instructions
from eie_eval.schema.item import (
    SINGLE_LABEL_TYPES,
    Item,
    ItemStatus,
    QuestionType,
    ReasonCode,
    Review,
    ReviewChecklist,
    ReviewDecision,
    ReviewRole,
)
from eie_eval.schema.result import Outcome
from eie_eval.scoring.mcq import (
    parse_labels,
    parse_matching,
    score_matching,
    score_multi,
    score_single,
)
from eie_eval.scoring.numeric import score_integer, score_numeric

REVIEWABLE = frozenset({ItemStatus.SUBMITTED, ItemStatus.IN_REVIEW, ItemStatus.ADJUDICATION})


class ReviewError(Exception):
    pass


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class FormEntry(_Strict):
    item_id: str = Field(min_length=1)
    version: int = Field(ge=1)
    content_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    # Filled before opening the key sheet.
    answer_given: str | None = None
    minutes: float | None = Field(default=None, ge=0)
    # Filled after opening the key sheet.
    self_assessed_match: bool | None = None  # descriptive items only
    # Every question of the review checklist; a blank form has them all null.
    checklist: dict[str, bool | None] | None = None
    decision: ReviewDecision | None = None
    reason_code: ReasonCode | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _checklist_questions(self) -> FormEntry:
        if self.checklist is not None and set(self.checklist) != set(ReviewChecklist.model_fields):
            raise ValueError("checklist must list exactly the review checklist questions")
        return self

    @property
    def complete(self) -> bool:
        return (
            self.answer_given is not None
            and self.decision is not None
            and self.checklist is not None
            and None not in self.checklist.values()
        )


class ReviewForm(_Strict):
    packet_id: str = Field(min_length=1)
    reviewer_id: str = Field(min_length=1)
    role: ReviewRole
    reviewed_on: dt.date | None = None
    entries: tuple[FormEntry, ...] = Field(min_length=1)


class NextStep(StrEnum):
    READY = "ready_to_freeze"
    ADJUDICATION = "adjudication"
    REVISE = "revise"
    REJECTED = "rejected"
    INCOMPLETE = "incomplete"


@dataclass(frozen=True)
class ItemComparison:
    item_id: str
    step: NextStep
    reviews: tuple[Review, ...]


def blind_match(item: Item, answer: str) -> bool | None:
    """Whether a reviewer's blind answer matches the key; ``None`` if it cannot be read."""
    qt, key = item.question_type, item.answer
    if qt in SINGLE_LABEL_TYPES or qt is QuestionType.MCQ_MULTI:
        labels = parse_labels(answer, {o.label for o in item.options})
        if labels is None:
            return None
        scorer = score_multi if qt is QuestionType.MCQ_MULTI else score_single
        outcome, _ = scorer(labels, key.options or ())
    elif qt is QuestionType.MATCHING:
        pairs = parse_matching(answer)
        if pairs is None:
            return None
        outcome, _ = score_matching(pairs, key.matching or {})
    elif qt is QuestionType.NUMERIC and key.numeric is not None:
        outcome, _ = score_numeric(answer, key.numeric)
    elif qt is QuestionType.INTEGER:
        outcome, _ = score_integer(answer, key.integer or 0)
    else:  # descriptive: the reviewer judges against the marking points
        return None
    if outcome is Outcome.UNPARSEABLE:
        return None
    return outcome is Outcome.CORRECT


# --- packets -----------------------------------------------------------------


def packet_id(reviewer_id: str, item_ids: list[str], today: dt.date) -> str:
    return f"{reviewer_id}-{today.isoformat()}-{sha256_text(','.join(sorted(item_ids)))[:8]}"


def make_packet(
    store_root: Path,
    placed: list[Placed],
    reviewer_id: str,
    item_ids: list[str],
    role: ReviewRole = ReviewRole.REVIEWER,
    today: dt.date | None = None,
) -> dict[str, Path]:
    """Write the blind packet, key sheet and blank form inside the store."""
    by_id = {p.item.id: p.item for p in placed}
    problems = []
    chosen: list[Item] = []
    for ident in item_ids:
        item = by_id.get(ident)
        if item is None:
            problems.append(f"{ident}: no such item")
        elif item.status not in REVIEWABLE:
            problems.append(f"{ident}: status {item.status} cannot be reviewed")
        elif item.provenance.author_id == reviewer_id:
            problems.append(f"{ident}: {reviewer_id} wrote this item and cannot review it")
        elif reviewer_id in {r.reviewer_id for r in item.reviews}:
            problems.append(f"{ident}: {reviewer_id} has already reviewed this version")
        else:
            chosen.append(item)
    if problems:
        raise ReviewError("; ".join(problems))
    if not chosen:
        raise ReviewError("no items given")
    today = today or dt.date.today()
    pid = packet_id(reviewer_id, item_ids, today)
    paths = {
        "packet": store_root / "reviews" / "packets" / f"{pid}.md",
        "keys": store_root / "reviews" / "keys" / f"{pid}.md",
        "form": store_root / "reviews" / "forms" / f"{pid}.yaml",
    }
    for path in paths.values():
        if path.exists():
            raise ReviewError(f"{path.name} already exists")
        path.parent.mkdir(parents=True, exist_ok=True)
    paths["packet"].write_text(_packet_text(pid, chosen), encoding="utf-8")
    paths["keys"].write_text(_key_text(pid, chosen), encoding="utf-8")
    form = {
        "packet_id": pid,
        "reviewer_id": reviewer_id,
        "role": str(role),
        "reviewed_on": None,
        "entries": [
            {
                "item_id": item.id,
                "version": item.version,
                "content_hash": content_hash(item),
                "answer_given": None,
                "minutes": None,
                "self_assessed_match": None,
                "checklist": dict.fromkeys(ReviewChecklist.model_fields),
                "decision": None,
                "reason_code": None,
                "notes": None,
            }
            for item in chosen
        ],
    }
    header = (
        "# Review form. First write answer_given and minutes for every item, using the\n"
        "# packet only. Then open the key sheet and fill in self_assessed_match\n"
        "# (descriptive items only), checklist, decision and reason_code.\n"
    )
    paths["form"].write_text(header + yaml.safe_dump(form, sort_keys=False), encoding="utf-8")
    return paths


def _packet_text(pid: str, items: list[Item]) -> str:
    lines = [
        f"# Blind packet {pid}",
        "",
        "Answer every question before opening the key sheet. Record your answer and",
        "the minutes it took in the form. Do not share this file outside the store.",
        "",
    ]
    for n, item in enumerate(items, start=1):
        lines += [f"## {n}. {item.id} (version {item.version}, {item.track}, {item.subject})", ""]
        lines += [item.stem.strip(), ""]
        lines += [f"{o.label}) {o.text}" for o in item.options]
        if item.match_lists is not None:
            lines += ["List I:"] + [f"{e.label}) {e.text}" for e in item.match_lists.left]
            lines += ["List II:"] + [f"{e.label}) {e.text}" for e in item.match_lists.right]
        lines += ["", f"Answer format: {answer_instructions(item)}", ""]
    return "\n".join(lines)


def _key_text(pid: str, items: list[Item]) -> str:
    lines = [f"# Key sheet for {pid}", "", "Open only after every blind answer is recorded.", ""]
    for item in items:
        key = item.answer.model_dump(mode="json", exclude_none=True)
        ref = item.syllabus_ref
        lines += [
            f"## {item.id} (version {item.version})",
            "",
            f"- Difficulty: {item.difficulty}; skill: {item.skill}",
            f"- Syllabus: {ref.map_id} / {ref.unit} / {ref.chapter}" if ref else "- Syllabus: none",
            f"- Key: {yaml.safe_dump(key, default_flow_style=True, width=1000).strip()}",
            "",
            "Reference solution:",
            "",
            item.reference_solution.strip(),
            "",
        ]
    return "\n".join(lines)


# --- forms and comparison ----------------------------------------------------


def load_forms(directory: Path) -> tuple[list[ReviewForm], list[Finding]]:
    forms: list[ReviewForm] = []
    findings: list[Finding] = []
    for path in sorted(directory.glob("*.yaml")):
        try:
            forms.append(ReviewForm.model_validate(yaml.safe_load(path.read_text("utf-8"))))
        except (yaml.YAMLError, ValidationError) as exc:
            findings.append(
                error("form.invalid", path.name, f"form is not valid ({type(exc).__name__})")
            )
    return forms, findings


def _review(form: ReviewForm, entry: FormEntry, match: bool | None) -> Review | None:
    if not entry.complete or form.reviewed_on is None:
        return None
    data: dict[str, Any] = {
        "reviewer_id": form.reviewer_id,
        "decision": entry.decision,
        "reviewed_on": form.reviewed_on,
        "answer_given": entry.answer_given,
        "minutes": entry.minutes,
        "role": form.role,
        "answer_matches_key": match,
        "checklist": ReviewChecklist.model_validate(entry.checklist),
        "reason_code": entry.reason_code,
        "notes": entry.notes,
    }
    return Review.model_validate(data)


def compare(
    placed: list[Placed], forms: list[ReviewForm]
) -> tuple[list[ItemComparison], BenchReport]:
    by_id = {p.item.id: p.item for p in placed if p.item.status not in INACTIVE}
    findings: list[Finding] = []
    gathered: dict[str, list[Review]] = defaultdict(list)
    unread: set[tuple[str, str]] = set()
    for form in forms:
        for entry in form.entries:
            item = by_id.get(entry.item_id)
            where = f"{form.packet_id}/{entry.item_id}"
            if item is None:
                findings.append(error("form.item", where, "no active item with this id"))
                continue
            if item.status not in REVIEWABLE:
                findings.append(
                    warning("form.status", where, f"the item is {item.status}; ignored")
                )
                continue
            if form.reviewer_id in {r.reviewer_id for r in item.reviews}:
                findings.append(warning("form.recorded", where, "already recorded on the item"))
                continue
            if entry.version != item.version or entry.content_hash != content_hash(item):
                findings.append(
                    warning("form.stale", where, "the form is for another version; ignored")
                )
                continue
            if form.reviewer_id == item.provenance.author_id:
                findings.append(error("form.author", where, "the author cannot review the item"))
                continue
            if entry.answer_given is not None and item.question_type is QuestionType.DESCRIPTIVE:
                match = entry.self_assessed_match
            elif entry.answer_given is not None:
                match = blind_match(item, entry.answer_given)
                if match is None:
                    unread.add((item.id, form.reviewer_id))
            else:
                match = None
            try:
                review = _review(form, entry, match)
            except ValidationError as exc:
                findings += [
                    error("form.entry", where, str(e["msg"]).removeprefix("Value error, "))
                    for e in exc.errors()
                ]
                continue
            if review is None:
                findings.append(warning("form.incomplete", where, "the entry is not complete"))
                continue
            gathered[item.id].append(review)
    results = []
    for ident in sorted(gathered):
        step, extra = _next_step(by_id[ident], gathered[ident])
        findings += extra
        results.append(ItemComparison(ident, step, tuple(gathered[ident])))
    findings += [
        warning("form.unreadable", f"{i}/{r}", "the blind answer could not be read; adjudicate")
        for i, r in sorted(unread)
    ]
    report = BenchReport(
        kind="compare",
        created_at=now_utc(),
        inputs={"forms": len(forms)},
        counts={"items": len(results), "by next step": _tally([str(r.step) for r in results])},
        findings=findings,
        tables={
            "Items": [
                {
                    "item": r.item_id,
                    "next step": str(r.step),
                    "reviews": ", ".join(
                        f"{v.reviewer_id}:{v.role}:{v.decision}:{_match_word(v.answer_matches_key)}"
                        for v in r.reviews
                    ),
                    "minutes": ", ".join(
                        f"{v.minutes:g}" for v in r.reviews if v.minutes is not None
                    ),
                }
                for r in results
            ]
        },
    )
    return results, report


def _match_word(match: bool | None) -> str:
    return "unread" if match is None else "match" if match else "no match"


def _tally(values: list[str]) -> dict[str, int]:
    out: dict[str, int] = {}
    for v in sorted(values):
        out[v] = out.get(v, 0) + 1
    return out


def _next_step(item: Item, reviews: list[Review]) -> tuple[NextStep, list[Finding]]:
    reviewers = [r for r in (*item.reviews, *reviews) if r.role is ReviewRole.REVIEWER]
    judges = [r for r in (*item.reviews, *reviews) if r.role is ReviewRole.ADJUDICATOR]
    findings: list[Finding] = []
    reviewer_ids = {r.reviewer_id for r in reviewers}
    judges_ok = [j for j in judges if j.reviewer_id not in reviewer_ids]
    if len(judges_ok) != len(judges):
        findings.append(error("form.adjudicator", item.id, "an adjudicator also reviewed the item"))
    if len(judges_ok) > 1:
        findings.append(error("form.adjudicator", item.id, "more than one adjudication"))
    if len(reviewers) < 2:
        return NextStep.INCOMPLETE, findings
    if judges_ok:
        decision = judges_ok[0].decision
        if decision is ReviewDecision.ACCEPT:
            return NextStep.READY, findings
        return (
            NextStep.REVISE if decision is ReviewDecision.REVISE else NextStep.REJECTED
        ), findings
    agreed = all(r.decision is ReviewDecision.ACCEPT and r.answer_matches_key for r in reviewers)
    return (NextStep.READY if agreed else NextStep.ADJUDICATION), findings
