from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.bench.check import Placed, collect
from eie_eval.bench.freeze import freeze
from eie_eval.bench.review import (
    ItemComparison,
    NextStep,
    ReviewError,
    blind_match,
    compare,
    load_forms,
    make_packet,
)
from eie_eval.bench.store import load_store
from eie_eval.schema.item import Item, QuestionType, ReviewChecklist, ReviewRole, load_item_set
from tests.bench_helpers import MARKER, make_store, store_item, write_items
from tests.conftest import ITEMS

TODAY = dt.date(2026, 12, 2)
FILE = "items/jee_main/fam.yaml"


def setup(tmp_path: Path, items: list[dict[str, Any]] | None = None) -> tuple[Path, list[Placed]]:
    root = make_store(tmp_path, synthetic=True)
    items = items or [store_item(1, synthetic=True), store_item(2, synthetic=True)]
    write_items(root, FILE, items, synthetic=True)
    placed, findings = collect(load_store(root))
    assert findings == []
    return root, placed


def packet(
    root: Path, placed: list[Placed], reviewer: str, role: ReviewRole = ReviewRole.REVIEWER
) -> Path:
    paths = make_packet(root, placed, reviewer, [p.item.id for p in placed], role, today=TODAY)
    return paths["form"]


def fill(form: Path, answer: str = "B", decision: str = "accept", **changes: Any) -> None:
    data = yaml.safe_load(form.read_text("utf-8"))
    data["reviewed_on"] = "2026-12-02"
    for entry in data["entries"]:
        entry.update(
            answer_given=answer,
            minutes=2.5,
            checklist=dict.fromkeys(ReviewChecklist.model_fields, True),
            decision=decision,
            reason_code=None if decision == "accept" else "ambiguous",
        )
        entry.update(changes)
    form.write_text(yaml.safe_dump(data), "utf-8")


def steps(root: Path, placed: list[Placed]) -> dict[str, NextStep]:
    forms, findings = load_forms(root / "reviews" / "forms")
    assert findings == []
    results, _ = compare(placed, forms)
    return {r.item_id: r.step for r in results}


def fixture_item(question_type: QuestionType) -> Item:
    return next(i for i in load_item_set(ITEMS).items if i.question_type is question_type)


@pytest.mark.parametrize(
    ("question_type", "wrong"),
    [
        (QuestionType.MCQ_SINGLE, "Z"),
        (QuestionType.MCQ_MULTI, "Z"),
        (QuestionType.ASSERTION_REASON, "Z"),
        (QuestionType.MATCHING, "P-9"),
        (QuestionType.NUMERIC, "123456"),
        (QuestionType.INTEGER, "123456"),
    ],
)
def test_blind_match(question_type: QuestionType, wrong: str) -> None:
    item = fixture_item(question_type)
    key = item.answer
    if key.options:
        answer = ", ".join(key.options)
    elif key.matching:
        answer = ", ".join(f"{k}-{v}" for k, v in key.matching.items())
    elif key.numeric:
        answer = str(key.numeric.value)
    else:
        answer = str(key.integer)
    assert blind_match(item, answer) is True
    assert blind_match(item, wrong) in (False, None)
    assert blind_match(item, "not an answer at all!") is None


def test_blind_match_leaves_descriptive_items_to_the_reviewer() -> None:
    assert blind_match(fixture_item(QuestionType.DESCRIPTIVE), "anything") is None


def test_packet_hides_the_key(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    paths = make_packet(root, placed, "rev-1", ["it-0001", "it-0002"], today=TODAY)
    blind = paths["packet"].read_text("utf-8")
    keys = paths["keys"].read_text("utf-8")
    assert "question number 1" in blind and "Answer format:" in blind
    assert f"{MARKER} solution." not in blind
    assert "Key:" not in blind and "author-1" not in blind and "medium" not in blind
    assert "Reference solution" in keys and "Key:" in keys
    form = yaml.safe_load(paths["form"].read_text("utf-8"))
    assert [e["item_id"] for e in form["entries"]] == ["it-0001", "it-0002"]
    assert all(e["answer_given"] is None for e in form["entries"])
    assert paths["packet"].parent == root / "reviews" / "packets"


def test_packet_lists_matching_columns(tmp_path: Path) -> None:
    matching = fixture_item(QuestionType.MATCHING).model_dump(mode="json")
    item = store_item(
        1,
        synthetic=True,
        question_type="matching",
        options=[],
        answer=matching["answer"],
        match_lists=matching["match_lists"],
    )
    root, placed = setup(tmp_path, [item])
    text = make_packet(root, placed, "rev-1", ["it-0001"], today=TODAY)["packet"].read_text("utf-8")
    assert "List I:" in text and "List II:" in text


def test_packet_refusals(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    for reviewer, ids, message in [
        ("author-1", ["it-0001"], "wrote this item"),
        ("rev-1", ["it-9999"], "no such item"),
        ("rev-1", [], "no items given"),
    ]:
        with pytest.raises(ReviewError, match=message):
            make_packet(root, placed, reviewer, ids, today=TODAY)
    make_packet(root, placed, "rev-1", ["it-0001"], today=TODAY)
    with pytest.raises(ReviewError, match="already exists"):
        make_packet(root, placed, "rev-1", ["it-0001"], today=TODAY)


def test_packet_refuses_frozen_and_reviewed_items(tmp_path: Path) -> None:
    review = {
        "reviewer_id": "rev-1",
        "decision": "accept",
        "reviewed_on": "2026-12-02",
        "answer_matches_key": True,
    }
    root, placed = setup(
        tmp_path,
        [
            store_item(1, synthetic=True, status="in_review", reviews=[review]),
            store_item(2, synthetic=True, status="rejected"),
        ],
    )
    with pytest.raises(ReviewError, match="already reviewed"):
        make_packet(root, placed, "rev-1", ["it-0001"], today=TODAY)
    with pytest.raises(ReviewError, match="cannot be reviewed"):
        make_packet(root, placed, "rev-2", ["it-0002"], today=TODAY)


def test_two_matching_accepts_are_ready_and_freeze(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    for reviewer in ("rev-1", "rev-2"):
        fill(packet(root, placed, reviewer))
    forms, _ = load_forms(root / "reviews" / "forms")
    results, report = compare(placed, forms)
    assert {r.step for r in results} == {NextStep.READY}
    assert report.ok
    assert MARKER not in report.to_markdown()

    dry, manifest = freeze(root, placed, results, write=False)
    assert manifest is None and dry.counts == {"ready": 2, "refused": 0}
    assert "status: submitted" in (root / FILE).read_text("utf-8")

    _, manifest = freeze(root, placed, results, write=True, today=TODAY)
    assert manifest is not None and manifest.name == "freeze-2026-12-02-2-items.yaml"
    data = yaml.safe_load(manifest.read_text("utf-8"))
    assert data["signed_by"] is None and len(data["items"]) == 2
    assert all(len(row["file_sha256"]) == 64 for row in data["items"])
    frozen = load_item_set(root / FILE).items
    assert all(i.status == "frozen" and len(i.reviews) == 2 for i in frozen)
    again, second = freeze(root, placed, results, write=True, today=TODAY)
    assert second is not None and second.name.endswith("-2.yaml")
    assert again.ok


def test_a_wrong_blind_answer_goes_to_adjudication(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    fill(packet(root, placed, "rev-1"))
    fill(packet(root, placed, "rev-2"), answer="A")
    assert set(steps(root, placed).values()) == {NextStep.ADJUDICATION}


@pytest.mark.parametrize(
    ("decision", "step"),
    [("accept", NextStep.READY), ("revise", NextStep.REVISE), ("reject", NextStep.REJECTED)],
)
def test_adjudication_decides(tmp_path: Path, decision: str, step: NextStep) -> None:
    root, placed = setup(tmp_path)
    fill(packet(root, placed, "rev-1"))
    fill(packet(root, placed, "rev-2"), answer="A")
    fill(packet(root, placed, "judge", ReviewRole.ADJUDICATOR), decision=decision)
    assert set(steps(root, placed).values()) == {step}


def test_one_review_is_incomplete_and_blank_entries_are_flagged(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    fill(packet(root, placed, "rev-1"))
    packet(root, placed, "rev-2")  # left blank
    forms, _ = load_forms(root / "reviews" / "forms")
    results, report = compare(placed, forms)
    assert {r.step for r in results} == {NextStep.INCOMPLETE}
    assert "form.incomplete" in {f.code for f in report.findings}


def test_form_problems(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    fill(packet(root, placed, "rev-1"), answer="no idea")
    fill(packet(root, placed, "rev-2"), decision="reject", reason_code=None)
    (root / "reviews" / "forms" / "broken.yaml").write_text("entries: [", "utf-8")
    forms, findings = load_forms(root / "reviews" / "forms")
    assert [f.code for f in findings] == ["form.invalid"]
    _, report = compare(placed, forms)
    found = {f.code for f in report.findings}
    assert {"form.unreadable", "form.entry"} <= found


def test_stale_unknown_and_author_forms(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    form = packet(root, placed, "rev-1")
    fill(form)
    data = yaml.safe_load(form.read_text("utf-8"))
    data["entries"][0]["version"] = 2
    data["entries"][1]["item_id"] = "it-9999"
    form.write_text(yaml.safe_dump(data), "utf-8")
    author = packet(root, placed, "rev-2")
    fill(author)
    data = yaml.safe_load(author.read_text("utf-8"))
    data["reviewer_id"] = "author-1"
    author.write_text(yaml.safe_dump(data), "utf-8")
    forms, _ = load_forms(root / "reviews" / "forms")
    _, report = compare(placed, forms)
    found = {f.code for f in report.findings}
    assert {"form.stale", "form.item", "form.author"} <= found


def test_recorded_reviews_and_inactive_items(tmp_path: Path) -> None:
    root, placed = setup(tmp_path)
    fill(packet(root, placed, "rev-1"))
    recorded = {
        "reviewer_id": "rev-1",
        "decision": "accept",
        "reviewed_on": "2026-12-02",
        "answer_matches_key": True,
    }
    later = [
        store_item(1, synthetic=True, status="in_review", reviews=[recorded]),
        store_item(2, synthetic=True, status="draft"),
    ]
    write_items(root, FILE, later, synthetic=True)
    placed, _ = collect(load_store(root))
    forms, _ = load_forms(root / "reviews" / "forms")
    _, report = compare(placed, forms)
    assert {"form.recorded", "form.status"} <= {f.code for f in report.findings}


def test_descriptive_items_use_the_self_assessment(tmp_path: Path) -> None:
    descriptive = store_item(
        1,
        synthetic=True,
        question_type="descriptive",
        options=[],
        answer={
            "options": None,
            "reference_text": "the expected points",
            "marking_points": [{"point": "states the idea", "marks": 1}],
        },
    )
    root, placed = setup(tmp_path, [descriptive])
    fill(packet(root, placed, "rev-1"), answer="my answer", self_assessed_match=True)
    fill(packet(root, placed, "rev-2"), answer="my answer", self_assessed_match=False)
    assert steps(root, placed) == {"it-0001": NextStep.ADJUDICATION}


def test_adjudicator_rules(tmp_path: Path) -> None:
    root, placed = setup(tmp_path, [store_item(1, synthetic=True)])
    fill(packet(root, placed, "rev-1"))
    fill(packet(root, placed, "rev-2"), answer="A")
    forms, _ = load_forms(root / "reviews" / "forms")
    first = next(f for f in forms if f.reviewer_id == "rev-1")
    judge = first.model_copy(update={"role": ReviewRole.ADJUDICATOR, "packet_id": "j"})
    results, report = compare(placed, [*forms, judge])
    assert "form.adjudicator" in {f.code for f in report.findings}  # also a reviewer
    assert results[0].step is NextStep.ADJUDICATION
    judges = [judge.model_copy(update={"reviewer_id": f"judge-{n}"}) for n in (1, 2)]
    results, report = compare(placed, [*forms, *judges])
    assert "form.adjudicator" in {f.code for f in report.findings}  # two adjudications


def test_freeze_refuses_items_that_break_the_rules(tmp_path: Path) -> None:
    root, placed = setup(tmp_path, [store_item(1, synthetic=True)])
    comparison = ItemComparison("it-0001", NextStep.READY, ())
    report, manifest = freeze(root, placed, [comparison], write=True)
    assert manifest is None
    assert [f.code for f in report.findings] == ["freeze.rule"]
    skipped, _ = freeze(root, placed, [ItemComparison("it-0001", NextStep.REVISE, ())], write=True)
    assert skipped.counts == {"ready": 0, "refused": 0}
