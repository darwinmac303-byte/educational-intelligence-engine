"""Numeric and integer answers.

A value given without a unit is read in the unit the question asks for (the
answer key's unit), as on an exam answer sheet. A value with a unit is
converted first; a unit of the wrong dimension is wrong, and a unit that
cannot be read makes the answer unparseable rather than wrong.
"""

from __future__ import annotations

import math
import re

from eie_eval.schema.item import NumericKey
from eie_eval.schema.result import Outcome
from eie_eval.verifier.units import UnitError, convert, dimensionless, parse_unit

_NUMBER = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
_QUANTITY = re.compile(
    rf"^\s*(?P<num>{_NUMBER})"
    r"(?:\s*(?:×|x|\*)\s*10\s*(?:\^|\*\*)\s*\(?\s*(?P<exp>[+-]?\d+)\s*\)?)?"
    r"\s*(?P<unit>.*?)\s*$"
)
_THOUSANDS = re.compile(r"(?<=\d),(?=\d{3}(?!\d))")


def parse_quantity(text: str) -> tuple[float, str | None] | None:
    """``"3.2 × 10^-4 m"`` → ``(0.00032, "m")``. ``None`` if no number leads."""
    match = _QUANTITY.match(_THOUSANDS.sub("", text))
    if match is None:
        return None
    value = float(match.group("num"))
    if match.group("exp") is not None:
        value *= 10.0 ** int(match.group("exp"))
    if not math.isfinite(value):
        return None
    unit = match.group("unit").rstrip(".").strip() or None
    return value, unit


def within_tolerance(candidate: float, reference: float, key: NumericKey) -> bool:
    allowed = max(key.abs_tol or 0.0, (key.rel_tol or 0.0) * abs(reference))
    return abs(candidate - reference) <= allowed


def score_numeric(answer: str, key: NumericKey) -> tuple[Outcome, str]:
    parsed = parse_quantity(answer)
    if parsed is None:
        return Outcome.UNPARSEABLE, "no number found"
    value, unit_text = parsed
    if unit_text is not None:
        try:
            given_unit = parse_unit(unit_text)
            wanted_unit = parse_unit(key.unit) if key.unit else dimensionless()
            value = convert(value, given_unit, wanted_unit)
        except UnitError as exc:
            if "different dimensions" in str(exc):
                return Outcome.INCORRECT, f"wrong dimension: {unit_text}"
            return Outcome.UNPARSEABLE, str(exc)
    if within_tolerance(value, key.value, key):
        return Outcome.CORRECT, ""
    return Outcome.INCORRECT, f"{value:.6g} is outside the tolerance of {key.value:.6g}"


def score_integer(answer: str, key: int) -> tuple[Outcome, str]:
    parsed = parse_quantity(answer)
    if parsed is None or parsed[1] is not None:
        return Outcome.UNPARSEABLE, "expected a whole number"
    value = parsed[0]
    if not value.is_integer():
        return Outcome.INCORRECT, f"{value:g} is not a whole number"
    if int(value) == key:
        return Outcome.CORRECT, ""
    return Outcome.INCORRECT, f"gave {int(value)}"
