"""Automatic scoring of model responses against an item's answer key."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from eie_eval.schema.item import SINGLE_LABEL_TYPES, Item, QuestionType
from eie_eval.schema.result import Outcome, ParseStatus
from eie_eval.scoring.extract import extract_answer, is_no_answer
from eie_eval.scoring.marking import MarkingBook
from eie_eval.scoring.mcq import (
    parse_labels,
    parse_matching,
    score_matching,
    score_multi,
    score_single,
)
from eie_eval.scoring.numeric import score_integer, score_numeric

SCORING_VERSION = "1"


@dataclass(frozen=True)
class ScoreResult:
    parse_status: ParseStatus
    extracted: str | None
    outcome: Outcome
    marks: Decimal | None
    max_marks: Decimal | None
    detail: str


def score_response(item: Item, text: str, book: MarkingBook) -> ScoreResult:
    rule = book.rule(item.track, item.question_type)
    extracted = extract_answer(text)

    def result(status: ParseStatus, outcome: Outcome, detail: str, chosen: int = 0) -> ScoreResult:
        return ScoreResult(
            parse_status=status,
            extracted=extracted,
            outcome=outcome,
            marks=rule.marks(outcome, chosen),
            max_marks=rule.correct,
            detail=detail,
        )

    if item.question_type is QuestionType.DESCRIPTIVE:
        return result(ParseStatus.NEEDS_HUMAN, Outcome.NEEDS_HUMAN, "graded by people")
    if extracted is None:
        return result(ParseStatus.UNPARSEABLE, Outcome.UNPARSEABLE, "no 'Answer:' line")
    if is_no_answer(extracted):
        return result(ParseStatus.NO_ANSWER, Outcome.UNATTEMPTED, "model gave no answer")

    key = item.answer
    qt = item.question_type
    if qt in SINGLE_LABEL_TYPES or qt is QuestionType.MCQ_MULTI:
        labels = parse_labels(extracted, {o.label for o in item.options})
        if labels is None:
            return result(
                ParseStatus.UNPARSEABLE, Outcome.UNPARSEABLE, "not a list of option labels"
            )
        scorer = score_multi if qt is QuestionType.MCQ_MULTI else score_single
        outcome, detail = scorer(labels, key.options or ())
    elif qt is QuestionType.MATCHING:
        pairs = parse_matching(extracted)
        if pairs is None:
            return result(ParseStatus.UNPARSEABLE, Outcome.UNPARSEABLE, "not a list of pairs")
        outcome, detail = score_matching(pairs, key.matching or {})
        labels = ()
    elif qt is QuestionType.NUMERIC and key.numeric is not None:
        outcome, detail = score_numeric(extracted, key.numeric)
        labels = ()
    else:  # integer
        outcome, detail = score_integer(extracted, key.integer or 0)
        labels = ()
    status = ParseStatus.UNPARSEABLE if outcome is Outcome.UNPARSEABLE else ParseStatus.PARSED
    return result(status, outcome, detail, chosen=len(labels))
