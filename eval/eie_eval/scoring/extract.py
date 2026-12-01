"""Pull the final answer out of a model response.

The prompt asks for a last line of the form ``Answer: ...``. Only that line is
read; the working above it is never searched for an answer, so a model gets no
credit for an answer it did not commit to.
"""

from __future__ import annotations

import re

_LINE = r"^[ \t>*_#-]*(?:final[ \t]+)?{word}[ \t*_]*[:=][ \t]*(?P<value>.*?)[ \t]*$"
_ANSWER = re.compile(_LINE.format(word="answer"), re.IGNORECASE | re.MULTILINE)
_VALUE = re.compile(_LINE.format(word="value"), re.IGNORECASE | re.MULTILINE)

NO_ANSWER_WORDS = frozenset({"", "none", "no answer", "skip", "skipped", "-", "n/a"})


def _last(pattern: re.Pattern[str], text: str) -> str | None:
    matches = list(pattern.finditer(text))
    if not matches:
        return None
    value = matches[-1].group("value").strip().strip("*_`").strip()
    if value.endswith(".") and not re.search(r"\d\.$", value):
        value = value[:-1].rstrip()
    return value


def extract_answer(text: str) -> str | None:
    """The value of the last ``Answer:`` line, or ``None`` if there is none."""
    return _last(_ANSWER, text)


def extract_value(text: str) -> str | None:
    """The value of the last ``Value:`` line (used by the MCQ consistency check)."""
    return _last(_VALUE, text)


def is_no_answer(value: str) -> bool:
    return value.strip().lower() in NO_ANSWER_WORDS
