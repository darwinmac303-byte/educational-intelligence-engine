"""Option-based answers (single correct, multiple correct, assertion and
reason) and matching answers."""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping

from eie_eval.schema.result import Outcome

_SPLIT = re.compile(r"(?:\s*[,;/&]\s*|\s+and\s+|\s+)", re.IGNORECASE)
_FILLER = frozenset({"OPTION", "OPTIONS"})
_PAIR = re.compile(r"^\s*([A-Za-z0-9]+)\s*(?:->|→|–|-|:|=)\s*([A-Za-z0-9]+)\s*$")


def parse_labels(text: str, valid: Collection[str]) -> tuple[str, ...] | None:
    """Option labels named in ``text``, or ``None`` if anything else is there."""
    labels: set[str] = set()
    for token in _SPLIT.split(text.strip().rstrip(".")):
        cleaned = token.strip("()[]{}.:").upper()
        if not cleaned or cleaned in _FILLER:
            continue
        if cleaned not in valid:
            return None
        labels.add(cleaned)
    return tuple(sorted(labels)) or None


def score_single(selected: tuple[str, ...], key: tuple[str, ...]) -> tuple[Outcome, str]:
    if len(selected) != 1:
        return Outcome.UNPARSEABLE, "more than one option given for a single-correct question"
    if selected == key:
        return Outcome.CORRECT, ""
    return Outcome.INCORRECT, f"chose {selected[0]}"


def score_multi(selected: tuple[str, ...], key: tuple[str, ...]) -> tuple[Outcome, str]:
    chosen, correct = set(selected), set(key)
    if chosen == correct:
        return Outcome.CORRECT, ""
    if chosen < correct:
        return Outcome.PARTIAL, f"{len(chosen)} of {len(correct)} correct options, none wrong"
    return Outcome.INCORRECT, f"chose {', '.join(sorted(chosen))}"


def parse_matching(text: str) -> dict[str, str] | None:
    pairs: dict[str, str] = {}
    for chunk in re.split(r"\s*[,;]\s*", text.strip().rstrip(".")):
        if not chunk:
            continue
        match = _PAIR.match(chunk)
        if match is None:
            return None
        left, right = match.group(1).upper(), match.group(2).upper()
        if left in pairs:
            return None
        pairs[left] = right
    return pairs or None


def score_matching(given: Mapping[str, str], key: Mapping[str, str]) -> tuple[Outcome, str]:
    expected = {k.upper(): v.upper() for k, v in key.items()}
    if not set(given) <= set(expected):
        return Outcome.UNPARSEABLE, "names items that are not in the question"
    right = sum(1 for k, v in expected.items() if given.get(k) == v)
    if right == len(expected):
        return Outcome.CORRECT, ""
    return Outcome.INCORRECT, f"{right} of {len(expected)} pairs correct"
