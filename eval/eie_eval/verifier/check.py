"""Choose the verifier check for an item's question type."""

from __future__ import annotations

from eie_eval.schema.item import SINGLE_LABEL_TYPES, Item, QuestionType
from eie_eval.scoring.extract import extract_value
from eie_eval.scoring.mcq import parse_labels
from eie_eval.verifier import VerifierResult, not_checkable
from eie_eval.verifier.numeric import verify_integer, verify_mcq_consistency, verify_numeric


def verify_response(item: Item, extracted: str | None, response_text: str) -> VerifierResult | None:
    """Run verifier v0 on one answer. ``None`` means there was nothing to verify
    (no answer, or a descriptive question graded by people)."""
    if extracted is None or item.question_type is QuestionType.DESCRIPTIVE:
        return None
    key = item.answer
    qt = item.question_type
    if qt is QuestionType.NUMERIC and key.numeric is not None:
        return verify_numeric(extracted, key.numeric)
    if qt is QuestionType.INTEGER and key.integer is not None:
        return verify_integer(extracted, key.integer)
    if qt in SINGLE_LABEL_TYPES:
        labels = parse_labels(extracted, {o.label for o in item.options}) or ()
        return verify_mcq_consistency(labels, item.options, extract_value(response_text))
    return not_checkable(str(qt), "verifier v0 has no check for this question type")
