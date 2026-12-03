"""Benchmark item schema, version 2 (Phase 0.5-B).

Version 2 adds to the 0.5-A schema and removes no field. Rules enforced here
(see ``docs/eval/ITEM_SCHEMA.md``):

* The four tracks are separate values and are never merged.
* ``cbse_class`` and ``language`` must be written explicitly on every item and
  may be ``null``. The schema applies no default. The owner's EIE-Bench v1
  decisions (English only; CBSE Classes 11 and 12) are enforced as benchmark
  policy by ``bench check``, not here, so the schema stays neutral.
* There is no "AI-generated" origin, and ``provenance.ai_assistance`` accepts
  only ``"none"``: EIE-Bench items are written by people.
* Synthetic test items must say so in their stem and carry no rights claim.
* An item's author can never review or adjudicate it.
* An item that is submitted or later has every author-side field filled.
* A frozen item has two independent blind reviews that match the key and
  accept it, or an independent adjudicator's accept after two reviews; settled
  rights; a contamination check; and no unresolved near-duplicate.
"""

from __future__ import annotations

import datetime as dt
import re
from enum import StrEnum
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

SCHEMA_VERSION = 2
SYNTHETIC_PREFIX = "[SYNTHETIC"

ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"
REF_PATTERN = r"^[a-z0-9][a-z0-9._-]{0,79}$"
SHA256_PATTERN = r"^[0-9a-f]{64}$"
REGISTER_ID_PATTERN = r"^RR-[0-9]{4,}$"


class Track(StrEnum):
    CBSE = "cbse"
    JEE_MAIN = "jee_main"
    JEE_ADVANCED = "jee_advanced"
    NEET = "neet"


class Difficulty(StrEnum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class QuestionType(StrEnum):
    MCQ_SINGLE = "mcq_single"
    MCQ_MULTI = "mcq_multi"
    NUMERIC = "numeric"
    INTEGER = "integer"
    MATCHING = "matching"
    ASSERTION_REASON = "assertion_reason"
    DESCRIPTIVE = "descriptive"


SINGLE_LABEL_TYPES = frozenset({QuestionType.MCQ_SINGLE, QuestionType.ASSERTION_REASON})
OPTION_TYPES = SINGLE_LABEL_TYPES | {QuestionType.MCQ_MULTI}


class BenchmarkSet(StrEnum):
    """EIE-Bench v1 sets (``AI_ARCHITECTURE.md`` §3.2)."""

    A = "A"  # problem solving
    B = "B"  # tutor dialogues
    C = "C"  # hallucination probes


class Skill(StrEnum):
    RECALL = "recall"
    CONCEPTUAL = "conceptual"
    SINGLE_STEP = "single_step"
    MULTI_STEP = "multi_step"
    MULTI_CONCEPT = "multi_concept"
    DIAGRAM = "diagram"


class Split(StrEnum):
    TRAIN = "train"  # calibration items only; never scored
    DEV = "dev"
    TEST = "test"


class Origin(StrEnum):
    ORIGINAL = "original"
    ADAPTED = "adapted"
    PAST_PAPER = "past_paper"
    SYNTHETIC = "synthetic"


class RightsStatus(StrEnum):
    OWNED = "owned"
    LICENSED = "licensed"
    PUBLIC_DOMAIN = "public_domain"
    PERMISSION_PENDING = "permission_pending"
    UNKNOWN = "unknown"
    NOT_APPLICABLE = "not_applicable"


SETTLED_RIGHTS = frozenset({RightsStatus.OWNED, RightsStatus.LICENSED, RightsStatus.PUBLIC_DOMAIN})


class ContaminationLabel(StrEnum):
    UNCHECKED = "unchecked"
    CLEAN = "clean"
    SUSPECTED = "suspected"
    CONTAMINATED = "contaminated"


class WebCheckResult(StrEnum):
    NO_MATCH = "no_match"
    PARTIAL_RESEMBLANCE = "partial_resemblance"  # the item stays, flagged in reports
    CLOSE_MATCH = "close_match"  # the item is rewritten or dropped


class DuplicateDecision(StrEnum):
    PENDING = "pending"
    DISTINCT = "distinct"
    VARIANT = "variant"  # an accepted variant in the same family
    DUPLICATE = "duplicate"


class ItemStatus(StrEnum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    ADJUDICATION = "adjudication"
    FROZEN = "frozen"
    REJECTED = "rejected"
    RETIRED = "retired"


# Statuses in which every author-side field must be filled.
AUTHOR_COMPLETE = frozenset(
    {ItemStatus.SUBMITTED, ItemStatus.IN_REVIEW, ItemStatus.ADJUDICATION, ItemStatus.FROZEN}
)


class ReviewDecision(StrEnum):
    ACCEPT = "accept"
    REVISE = "revise"
    REJECT = "reject"


class ReviewRole(StrEnum):
    REVIEWER = "reviewer"
    ADJUDICATOR = "adjudicator"


class ReasonCode(StrEnum):
    """Reason codes from ``CONTENT_PIPELINE.md`` §4.3."""

    WRONG_KEY = "wrong_key"
    AMBIGUOUS = "ambiguous"
    OUT_OF_SYLLABUS = "out_of_syllabus"
    DUPLICATE = "duplicate"
    RIGHTS_ISSUE = "rights_issue"
    POOR_EXPLANATION = "poor_explanation"
    FORMATTING = "formatting"
    OTHER = "other"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Option(_Strict):
    label: str = Field(pattern=r"^[A-Z]$")
    text: str = Field(min_length=1)


class MatchEntry(_Strict):
    label: str = Field(pattern=r"^[A-Za-z0-9]{1,4}$")
    text: str = Field(min_length=1)


class MatchLists(_Strict):
    left: tuple[MatchEntry, ...] = Field(min_length=2)
    right: tuple[MatchEntry, ...] = Field(min_length=2)


class NumericKey(_Strict):
    value: float
    unit: str | None = None
    abs_tol: float | None = Field(default=None, ge=0)
    rel_tol: float | None = Field(default=None, ge=0)
    exact: str | None = None
    # The answer format the official instructions require: an id from the
    # track's pattern map (checked by ``bench check``).
    format: str | None = Field(default=None, pattern=REF_PATTERN)

    @model_validator(mode="after")
    def _needs_tolerance(self) -> NumericKey:
        if self.abs_tol is None and self.rel_tol is None:
            raise ValueError("numeric answers need abs_tol or rel_tol; none is assumed")
        return self


class MarkingPoint(_Strict):
    point: str = Field(min_length=1)
    marks: float = Field(gt=0)


class AnswerKey(_Strict):
    options: tuple[str, ...] | None = None
    numeric: NumericKey | None = None
    integer: int | None = None
    matching: dict[str, str] | None = None
    reference_text: str | None = None
    # v2: a machine-checkable expression that must equal ``integer`` exactly.
    integer_exact: str | None = None
    # v2: descriptive items are marked by points.
    marking_points: tuple[MarkingPoint, ...] | None = None


class SyllabusRef(_Strict):
    """A place in an official syllabus map (``eval/syllabus/``)."""

    map_id: str = Field(pattern=REF_PATTERN)
    unit: str = Field(pattern=REF_PATTERN)
    chapter: str = Field(pattern=REF_PATTERN)
    topics: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _topic_ids(self) -> SyllabusRef:
        for topic in self.topics:
            if not re.match(REF_PATTERN, topic):
                raise ValueError(f"topic id {topic!r} is not a valid id")
        if len(set(self.topics)) != len(self.topics):
            raise ValueError("topic ids must be unique")
        return self


class Media(_Strict):
    file: str = Field(min_length=1)
    alt_text: str = Field(min_length=1)
    sha256: str = Field(pattern=SHA256_PATTERN)


class Provenance(_Strict):
    origin: Origin
    author_id: str = Field(min_length=1)
    created_on: dt.date
    source: str | None = None
    source_url: str | None = None
    notes: str | None = None
    # v2: the author's declarations. Only these values are accepted.
    originality_declaration: Literal[True] | None = None
    ai_assistance: Literal["none"] | None = None


class Rights(_Strict):
    status: RightsStatus
    holder: str | None = None
    evidence: str | None = None
    register_id: str | None = Field(default=None, pattern=REGISTER_ID_PATTERN)


class ReviewChecklist(_Strict):
    """The reviewer checklist (``CONTENT_PIPELINE.md`` §4.3), one answer each."""

    clear_wording: bool
    one_defensible_answer: bool
    sufficient_data: bool
    key_correct: bool
    solution_correct: bool
    in_syllabus: bool
    difficulty_right_for_track: bool
    no_copied_text: bool


class Review(_Strict):
    reviewer_id: str = Field(min_length=1)
    decision: ReviewDecision
    reviewed_on: dt.date
    answer_given: str | None = None  # the blind answer, given before seeing the key
    minutes: float | None = Field(default=None, ge=0)  # time to the blind answer
    role: ReviewRole = ReviewRole.REVIEWER
    answer_matches_key: bool | None = None  # set by ``bench compare``
    checklist: ReviewChecklist | None = None
    reason_code: ReasonCode | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _reason(self) -> Review:
        if self.decision is not ReviewDecision.ACCEPT and self.reason_code is None:
            raise ValueError("a revise or reject decision needs a reason_code")
        if (
            self.decision is ReviewDecision.ACCEPT
            and self.checklist is not None
            and not all(self.checklist.model_dump().values())
        ):
            raise ValueError("an accept decision needs every checklist answer to be true")
        return self


class WebCheck(_Strict):
    checked_by: str = Field(min_length=1)
    checked_on: dt.date
    queries: tuple[str, ...] = Field(min_length=2)
    result: WebCheckResult
    notes: str | None = None


class NearDuplicate(_Strict):
    item_id: str = Field(pattern=ID_PATTERN)
    similarity: float = Field(ge=0, le=1)
    decision: DuplicateDecision


class Contamination(_Strict):
    label: ContaminationLabel
    checked_on: dt.date | None = None
    method: str | None = None
    content_hash: str | None = Field(default=None, pattern=SHA256_PATTERN)
    nearest_duplicate: NearDuplicate | None = None
    web_check: WebCheck | None = None


_ANSWER_FIELD_FOR = {
    QuestionType.MCQ_SINGLE: "options",
    QuestionType.ASSERTION_REASON: "options",
    QuestionType.MCQ_MULTI: "options",
    QuestionType.NUMERIC: "numeric",
    QuestionType.INTEGER: "integer",
    QuestionType.MATCHING: "matching",
    QuestionType.DESCRIPTIVE: "reference_text",
}


class Item(_Strict):
    id: str = Field(pattern=ID_PATTERN)
    track: Track
    subject: str = Field(min_length=1)
    # Kept from v1 for compatibility; real v2 items leave it null and use syllabus_ref.
    chapter: str | None = None
    difficulty: Difficulty
    question_type: QuestionType
    stem: str = Field(min_length=1)
    options: tuple[Option, ...] = ()
    answer: AnswerKey
    # Required but nullable: no default is applied (see the module docstring).
    cbse_class: int | None
    language: str | None = Field(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
    provenance: Provenance
    rights: Rights
    reviews: tuple[Review, ...] = ()
    split: Split
    contamination: Contamination
    status: ItemStatus
    version: int = Field(default=1, ge=1)
    # --- added in schema v2 ---
    benchmark_set: BenchmarkSet
    family_id: str = Field(pattern=ID_PATTERN)
    skill: Skill
    expected_solve_minutes: float = Field(gt=0)
    reference_solution: str = Field(min_length=1)
    syllabus_ref: SyllabusRef | None = None
    pattern_ref: str | None = Field(default=None, pattern=REF_PATTERN)
    marking_ref: str | None = Field(default=None, pattern=REF_PATTERN)
    match_lists: MatchLists | None = None
    media: tuple[Media, ...] = ()

    @model_validator(mode="after")
    def _check(self) -> Item:
        self._check_answer()
        self._check_track_fields()
        self._check_provenance()
        self._check_reviews()
        if self.status in AUTHOR_COMPLETE:
            self._check_author_complete()
        if self.status is ItemStatus.FROZEN:
            self._check_frozen()
        return self

    def _check_answer(self) -> None:
        qt = self.question_type
        wanted = _ANSWER_FIELD_FOR[qt]
        for name in _ANSWER_FIELD_FOR.values():
            present = getattr(self.answer, name) is not None
            if name == wanted and not present:
                raise ValueError(f"{qt} items need answer.{name}")
            if name != wanted and present:
                raise ValueError(f"answer.{name} is not allowed for {qt} items")
        if self.answer.integer_exact is not None and qt is not QuestionType.INTEGER:
            raise ValueError("answer.integer_exact is only for integer items")
        if self.answer.marking_points is not None and qt is not QuestionType.DESCRIPTIVE:
            raise ValueError("answer.marking_points is only for descriptive items")
        labels = [o.label for o in self.options]
        if len(set(labels)) != len(labels):
            raise ValueError("option labels must be unique")
        if qt in OPTION_TYPES:
            if len(labels) < 2:
                raise ValueError(f"{qt} items need at least two options")
            chosen = self.answer.options or ()
            if len(set(chosen)) != len(chosen) or not chosen:
                raise ValueError("answer.options must be non-empty and unique")
            if not set(chosen) <= set(labels):
                raise ValueError("answer.options must be labels of this item's options")
            if qt in SINGLE_LABEL_TYPES and len(chosen) != 1:
                raise ValueError(f"{qt} items have exactly one correct option")
        elif labels:
            raise ValueError(f"{qt} items do not take options")
        if qt is QuestionType.MATCHING:
            self._check_matching()
        elif self.match_lists is not None:
            raise ValueError("match_lists are only for matching items")

    def _check_matching(self) -> None:
        pairs = self.answer.matching or {}
        if len(pairs) < 2:
            raise ValueError("matching items need at least two pairs")
        if self.match_lists is None:
            raise ValueError("matching items need match_lists (the two labelled lists)")
        left = [e.label for e in self.match_lists.left]
        right = [e.label for e in self.match_lists.right]
        if len(set(left)) != len(left) or len(set(right)) != len(right):
            raise ValueError("match_lists labels must be unique within each list")
        if set(pairs) != set(left):
            raise ValueError("answer.matching must pair every left label exactly once")
        if not set(pairs.values()) <= set(right):
            raise ValueError("answer.matching values must be right-list labels")

    def _check_track_fields(self) -> None:
        if self.cbse_class is not None:
            if self.track is not Track.CBSE:
                raise ValueError("cbse_class is only allowed on CBSE items")
            if not 1 <= self.cbse_class <= 12:
                raise ValueError("cbse_class must be between 1 and 12")

    def _check_provenance(self) -> None:
        origin = self.provenance.origin
        if origin is Origin.SYNTHETIC:
            if not self.stem.startswith(SYNTHETIC_PREFIX):
                raise ValueError(f"synthetic items must start their stem with {SYNTHETIC_PREFIX!r}")
            if self.rights.status is not RightsStatus.NOT_APPLICABLE:
                raise ValueError("synthetic items carry rights status not_applicable")
        else:
            if self.stem.startswith(SYNTHETIC_PREFIX):
                raise ValueError("only synthetic items may be labelled synthetic")
            if self.rights.status is RightsStatus.NOT_APPLICABLE:
                raise ValueError("non-synthetic items need a rights status")
        if origin in (Origin.ADAPTED, Origin.PAST_PAPER) and not self.provenance.source:
            raise ValueError(f"{origin} items must record their source")

    def _check_reviews(self) -> None:
        author = self.provenance.author_id
        people = [r.reviewer_id for r in self.reviews]
        if author in people:
            raise ValueError("an item's author cannot review it")
        if len(set(people)) != len(people):
            raise ValueError("each reviewer may review an item once")
        if len(self._adjudications()) > 1:
            raise ValueError("an item version has at most one adjudication")

    def _reviewer_reviews(self) -> list[Review]:
        return [r for r in self.reviews if r.role is ReviewRole.REVIEWER]

    def _adjudications(self) -> list[Review]:
        return [r for r in self.reviews if r.role is ReviewRole.ADJUDICATOR]

    def _check_author_complete(self) -> None:
        where = f"{self.status} items"
        if self.syllabus_ref is None:
            raise ValueError(f"{where} need syllabus_ref")
        if self.pattern_ref is None or self.marking_ref is None:
            raise ValueError(f"{where} need pattern_ref and marking_ref")
        if self.provenance.originality_declaration is None:
            raise ValueError(f"{where} need provenance.originality_declaration: true")
        if self.provenance.ai_assistance is None:
            raise ValueError(f"{where} need provenance.ai_assistance: none")
        if self.contamination.content_hash is None:
            raise ValueError(f"{where} need contamination.content_hash")
        if self.question_type is QuestionType.DESCRIPTIVE and not self.answer.marking_points:
            raise ValueError(f"descriptive {where} need answer.marking_points")
        if self.is_synthetic:
            return
        if self.rights.register_id is None:
            raise ValueError(f"{where} need rights.register_id")
        check = self.contamination.web_check
        if check is None:
            raise ValueError(f"{where} need contamination.web_check")
        if check.result is WebCheckResult.CLOSE_MATCH:
            raise ValueError("an item with a close web match must be rewritten or dropped")
        if self.question_type is QuestionType.NUMERIC and not (
            self.answer.numeric and self.answer.numeric.exact
        ):
            raise ValueError(f"numeric {where} need answer.numeric.exact for recomputation")
        if self.question_type is QuestionType.INTEGER and self.answer.integer_exact is None:
            raise ValueError(f"integer {where} need answer.integer_exact for recomputation")

    def _check_frozen(self) -> None:
        reviewers = self._reviewer_reviews()
        matched_accepts = {
            r.reviewer_id
            for r in reviewers
            if r.decision is ReviewDecision.ACCEPT and r.answer_matches_key is True
        }
        adjudicated = [
            a
            for a in self._adjudications()
            if a.decision is ReviewDecision.ACCEPT
            and a.reviewer_id not in {r.reviewer_id for r in reviewers}
        ]
        if len(matched_accepts) < 2 and not (adjudicated and len(reviewers) >= 2):
            raise ValueError(
                "frozen items need two accepting reviews by different reviewers whose blind "
                "answers match the key, or an independent adjudicator's accept after two reviews"
            )
        # Synthetic items always carry not_applicable rights (checked above), so the
        # rights rule applies to real items only; the dry run (B10) freezes synthetic ones.
        if not self.is_synthetic and self.rights.status not in SETTLED_RIGHTS:
            raise ValueError("frozen items need settled rights")
        if self.contamination.label is ContaminationLabel.UNCHECKED:
            raise ValueError("frozen items need a contamination check")
        near = self.contamination.nearest_duplicate
        if near is not None and near.decision not in (
            DuplicateDecision.DISTINCT,
            DuplicateDecision.VARIANT,
        ):
            raise ValueError("frozen items cannot have an unresolved or confirmed duplicate")

    @property
    def is_synthetic(self) -> bool:
        return self.provenance.origin is Origin.SYNTHETIC


class ItemSetMeta(_Strict):
    synthetic: bool
    description: str = Field(min_length=1)
    schema_version: Literal[2]
    benchmark_version: str | None = None
    # The store's canary string. Required on real item files by ``bench check``.
    canary: str | None = None


class ItemSet(_Strict):
    meta: ItemSetMeta
    items: tuple[Item, ...]


class ItemValidationError(Exception):
    """Raised when an item file fails validation. ``errors`` lists every problem."""

    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


def _format_error(where: str, exc: ValidationError) -> list[str]:
    # Only the location and the message are reported, never the input value,
    # so error reports never contain item text.
    out = []
    for err in exc.errors():
        loc = ".".join(str(p) for p in err["loc"]) or "item"
        out.append(f"{where}: {loc}: {err['msg']}")
    return out


def parse_item_set(raw: Any) -> ItemSet:
    """Validate already-loaded YAML/JSON data, collecting every error."""
    if not isinstance(raw, dict) or "items" not in raw or "meta" not in raw:
        raise ItemValidationError(["file must be a mapping with 'meta' and 'items'"])
    errors: list[str] = []
    raw_meta = raw["meta"]
    if isinstance(raw_meta, dict) and "schema_version" not in raw_meta:
        errors.append(
            f"meta: schema_version is missing; this looks like a schema v1 file. "
            f"Item files now need schema_version: {SCHEMA_VERSION}"
        )
    try:
        meta = ItemSetMeta.model_validate(raw_meta)
    except ValidationError as exc:
        errors.extend(_format_error("meta", exc))
        meta = None
    raw_items = raw["items"]
    if not isinstance(raw_items, list):
        raise ItemValidationError([*errors, "'items' must be a list"])
    items: list[Item] = []
    for index, raw_item in enumerate(raw_items):
        ident = raw_item.get("id", f"#{index}") if isinstance(raw_item, dict) else f"#{index}"
        try:
            items.append(Item.model_validate(raw_item))
        except ValidationError as exc:
            errors.extend(_format_error(f"item {ident}", exc))
    seen: set[str] = set()
    for item in items:
        if item.id in seen:
            errors.append(f"item {item.id}: duplicate id")
        seen.add(item.id)
    if meta is not None:
        for item in items:
            if item.is_synthetic != meta.synthetic:
                errors.append(
                    f"item {item.id}: origin does not match meta.synthetic={meta.synthetic}"
                )
    if errors or meta is None:
        raise ItemValidationError(errors)
    return ItemSet(meta=meta, items=tuple(items))


def load_item_set(path: Path) -> ItemSet:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        # The YAML error text can quote the file, so only its position is reported.
        mark = getattr(exc, "problem_mark", None)
        where = f" at line {mark.line + 1}" if mark is not None else ""
        raise ItemValidationError([f"{path}: not valid YAML{where}"]) from exc
    return parse_item_set(raw)
