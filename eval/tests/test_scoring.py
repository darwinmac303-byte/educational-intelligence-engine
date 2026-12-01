from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest

from eie_eval.schema.item import Item, NumericKey, load_item_set
from eie_eval.schema.result import Outcome, ParseStatus
from eie_eval.scoring import score_response
from eie_eval.scoring.extract import extract_answer, extract_value, is_no_answer
from eie_eval.scoring.marking import MarkingBook
from eie_eval.scoring.mcq import parse_labels, parse_matching, score_matching, score_multi
from eie_eval.scoring.numeric import parse_quantity, score_integer, score_numeric
from tests.conftest import ITEMS, MARKING

ITEM_SET = {i.id: i for i in load_item_set(ITEMS).items}
BOOK = MarkingBook.load(MARKING)


def item_of(track: str, question_type: str) -> Item:
    return next(
        i for i in ITEM_SET.values() if i.track == track and i.question_type == question_type
    )


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Working...\nAnswer: B", "B"),
        ("answer = 3.2 m/s.", "3.2 m/s"),
        ("**Final Answer:** A, C", "A, C"),
        ("Answer: 4.\n", "4."),
        ("Answer: A\nmore text\nAnswer: C", "C"),
        ("The answer is B", None),
        ("", None),
        ("Answer:", ""),
    ],
)
def test_extract_answer(text: str, expected: str | None) -> None:
    assert extract_answer(text) == expected


def test_extract_value_and_no_answer() -> None:
    assert extract_value("Value: 12 m\nAnswer: B") == "12 m"
    assert extract_value("Answer: B") is None
    assert is_no_answer("None") and is_no_answer("  ") and not is_no_answer("A")


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("B", ("B",)),
        ("(b)", ("B",)),
        ("Option C", ("C",)),
        ("A, C", ("A", "C")),
        ("C and A", ("A", "C")),
        ("A; B / D", ("A", "B", "D")),
        ("A A", ("A",)),
        ("E", None),
        ("B because", None),
        ("", None),
    ],
)
def test_parse_labels(text: str, expected: tuple[str, ...] | None) -> None:
    assert parse_labels(text, {"A", "B", "C", "D"}) == expected


def test_multi_outcomes() -> None:
    assert score_multi(("A", "C"), ("A", "C"))[0] is Outcome.CORRECT
    assert score_multi(("A",), ("A", "C"))[0] is Outcome.PARTIAL
    assert score_multi(("A", "B"), ("A", "C"))[0] is Outcome.INCORRECT


def test_matching() -> None:
    assert parse_matching("P-2, Q→3; R:1") == {"P": "2", "Q": "3", "R": "1"}
    assert parse_matching("P-2, P-3") is None
    assert parse_matching("P 2") is None
    assert parse_matching("") is None
    key = {"P": "2", "Q": "3"}
    assert score_matching({"P": "2", "Q": "3"}, key)[0] is Outcome.CORRECT
    assert score_matching({"P": "2"}, key) == (Outcome.INCORRECT, "1 of 2 pairs correct")
    assert score_matching({"Z": "2"}, key)[0] is Outcome.UNPARSEABLE


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("3.2", (3.2, None)),
        ("3.2 m/s", (3.2, "m/s")),
        ("-4e-3 kg", (-0.004, "kg")),
        ("3.2 × 10^-4 m", (3.2e-4, "m")),
        ("2.5 x 10^(3) J", (2500.0, "J")),
        ("1,250 N", (1250.0, "N")),
        ("about 3", None),
        ("", None),
    ],
)
def test_parse_quantity(text: str, expected: tuple[float, str | None] | None) -> None:
    result = parse_quantity(text)
    if expected is None:
        assert result is None
    else:
        assert result is not None
        assert result[0] == pytest.approx(expected[0])
        assert result[1] == expected[1]


KEY = NumericKey(value=12.0, unit="m/s", rel_tol=0.01)


@pytest.mark.parametrize(
    ("answer", "outcome"),
    [
        ("12", Outcome.CORRECT),  # no unit: read in the asked unit
        ("12.1 m/s", Outcome.CORRECT),  # within 1 %
        ("12.2 m/s", Outcome.INCORRECT),  # outside 1 %
        ("43.2 km/h", Outcome.CORRECT),  # converted
        ("1200 cm/s", Outcome.CORRECT),
        ("12 m", Outcome.INCORRECT),  # wrong dimension
        ("12 ft/s", Outcome.INCORRECT),  # convertible, but 12 ft/s is about 3.66 m/s
        ("12 blorps", Outcome.UNPARSEABLE),
        ("12 m/s; maybe", Outcome.UNPARSEABLE),
        ("twelve", Outcome.UNPARSEABLE),
    ],
)
def test_numeric_scoring(answer: str, outcome: Outcome) -> None:
    assert score_numeric(answer, KEY)[0] is outcome


def test_numeric_absolute_tolerance_and_dimensionless() -> None:
    key = NumericKey(value=0.0, abs_tol=0.001)
    assert score_numeric("0.0009", key)[0] is Outcome.CORRECT
    assert score_numeric("0.002", key)[0] is Outcome.INCORRECT
    assert score_numeric("0.0005 m", key)[0] is Outcome.INCORRECT


@pytest.mark.parametrize(
    ("answer", "outcome"),
    [("42", Outcome.CORRECT), ("42.0", Outcome.CORRECT), ("+42", Outcome.CORRECT),
     ("41", Outcome.INCORRECT), ("42.5", Outcome.INCORRECT), ("42 kg", Outcome.UNPARSEABLE),
     ("forty", Outcome.UNPARSEABLE)],
)  # fmt: skip
def test_integer_scoring(answer: str, outcome: Outcome) -> None:
    assert score_integer(answer, 42)[0] is outcome


def test_score_response_single_correct() -> None:
    item = item_of("jee_main", "mcq_single")
    right = item.answer.options[0]  # type: ignore[index]
    result = score_response(item, f"Working\nAnswer: {right}", BOOK)
    assert (result.outcome, result.parse_status, result.marks) == (
        Outcome.CORRECT,
        ParseStatus.PARSED,
        Decimal("5"),
    )
    wrong = next(o.label for o in item.options if o.label != right)
    assert score_response(item, f"Answer: {wrong}", BOOK).marks == Decimal("-2")
    two = score_response(item, f"Answer: {right}, {wrong}", BOOK)
    assert two.outcome is Outcome.UNPARSEABLE and two.marks == Decimal("0")


def test_score_response_parse_states() -> None:
    item = item_of("neet", "mcq_single")
    missing = score_response(item, "I think it is B", BOOK)
    assert (missing.outcome, missing.parse_status) == (Outcome.UNPARSEABLE, ParseStatus.UNPARSEABLE)
    skipped = score_response(item, "Answer: none", BOOK)
    assert (skipped.outcome, skipped.parse_status) == (Outcome.UNATTEMPTED, ParseStatus.NO_ANSWER)
    junk = score_response(item, "Answer: the second one", BOOK)
    assert junk.outcome is Outcome.UNPARSEABLE


def test_score_response_partial_marks_per_track() -> None:
    advanced = item_of("jee_advanced", "mcq_multi")
    key = advanced.answer.options or ()
    assert len(key) == 2
    partial = score_response(advanced, f"Answer: {key[0]}", BOOK)
    assert partial.outcome is Outcome.PARTIAL and partial.marks == Decimal("2")
    cbse = item_of("cbse", "mcq_multi")
    no_partial = score_response(cbse, f"Answer: {(cbse.answer.options or ())[0]}", BOOK)
    assert no_partial.outcome is Outcome.PARTIAL and no_partial.marks == Decimal("0")


def test_score_response_other_types() -> None:
    numeric = item_of("jee_main", "numeric")
    assert numeric.answer.numeric is not None
    assert (
        score_response(numeric, f"Answer: {numeric.answer.numeric.value}", BOOK).outcome
        is Outcome.CORRECT
    )
    integer = item_of("jee_main", "integer")
    assert (
        score_response(integer, f"Answer: {integer.answer.integer}", BOOK).outcome
        is Outcome.CORRECT
    )
    matching = item_of("jee_main", "matching")
    assert score_response(matching, "Answer: P-2, Q-3, R-1", BOOK).outcome is Outcome.CORRECT
    assert score_response(matching, "Answer: whatever", BOOK).outcome is Outcome.UNPARSEABLE
    descriptive = item_of("jee_main", "descriptive")
    human = score_response(descriptive, "Answer: because", BOOK)
    assert human.outcome is Outcome.NEEDS_HUMAN and human.marks is None


def _edge(item: Item, text: str) -> Any:
    return score_response(item, text, BOOK).outcome


def test_edge_cases_never_score_as_correct() -> None:
    for item in ITEM_SET.values():
        for text in ("", "Answer:", "Answer: ???", "Answer: A B C D E"):
            assert _edge(item, text) is not Outcome.CORRECT
