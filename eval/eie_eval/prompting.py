"""The prompt sent for each item. Changing it changes ``PROMPT_VERSION``,
which is part of every run hash."""

from __future__ import annotations

from eie_eval.schema.item import Item, QuestionType

PROMPT_VERSION = "1"

SYSTEM_PROMPT = (
    "You are answering an exam practice question. Work it out briefly, then end "
    "with exactly one final line of the form 'Answer: <your answer>'."
)

_FORMAT = {
    QuestionType.MCQ_SINGLE: "Exactly one option is correct. Give its letter, e.g. 'Answer: B'.",
    QuestionType.ASSERTION_REASON: (
        "Exactly one option is correct. Give its letter, e.g. 'Answer: B'."
    ),
    QuestionType.MCQ_MULTI: (
        "One or more options are correct. Give every correct letter, separated by "
        "commas, e.g. 'Answer: A, C'."
    ),
    QuestionType.NUMERIC: (
        "Give a number. If the answer has a unit, write it after the number, "
        "e.g. 'Answer: 3.2 m/s'."
    ),
    QuestionType.INTEGER: "Give a whole number, e.g. 'Answer: 7'.",
    QuestionType.MATCHING: (
        "Give each pair as left-right, separated by commas, e.g. 'Answer: P-2, Q-1'."
    ),
    QuestionType.DESCRIPTIVE: "Write your answer in a few sentences after 'Answer:'.",
}

_VALUE_HINT = (
    "If you chose the option from a calculation, add a line 'Value: <number and unit>' "
    "just before the Answer line."
)


def user_prompt(item: Item) -> str:
    parts = [item.stem.strip()]
    if item.options:
        parts.append("\n".join(f"{o.label}) {o.text}" for o in item.options))
    parts.append(_FORMAT[item.question_type])
    if item.question_type in (QuestionType.MCQ_SINGLE, QuestionType.ASSERTION_REASON):
        parts.append(_VALUE_HINT)
    return "\n\n".join(parts)
