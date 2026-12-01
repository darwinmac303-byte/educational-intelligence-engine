"""Unit parsing, conversion and dimensional analysis (Pint).

Unit strings from model output are checked against a character whitelist
before Pint sees them, and Pint's own parser is used (it does not call
Python's ``eval``).
"""

from __future__ import annotations

import re
from functools import lru_cache

import pint

_UREG = pint.UnitRegistry()
_ALLOWED = re.compile(r"^[A-Za-zµμΩ0-9 ^*/·.()\-]{1,40}$")


class UnitError(ValueError):
    pass


def _normalise(text: str) -> str:
    return text.strip().replace("·", "*").replace("^", "**").replace("μ", "u").replace("µ", "u")


@lru_cache(maxsize=512)
def parse_unit(text: str) -> pint.Unit:
    """Parse a unit string, e.g. ``"m/s^2"`` or ``"kJ mol^-1"``."""
    if not _ALLOWED.match(text):
        raise UnitError(f"unit {text!r} has characters that are not allowed")
    normalised = re.sub(r"(?<=[A-Za-z0-9)])\s+(?=[A-Za-z(])", "*", _normalise(text))
    try:
        parsed = _UREG.parse_expression(normalised)
    except Exception as exc:  # Pint raises several unrelated exception types
        raise UnitError(f"unknown unit {text!r}") from exc
    if not isinstance(parsed, pint.Quantity) or parsed.magnitude != 1:
        raise UnitError(f"{text!r} is not a plain unit")
    unit: pint.Unit = parsed.units
    return unit


def same_dimension(a: pint.Unit, b: pint.Unit) -> bool:
    return bool(a.dimensionality == b.dimensionality)


def is_dimensionless(unit: pint.Unit) -> bool:
    return bool(unit.dimensionless)


def convert(value: float, from_unit: pint.Unit, to_unit: pint.Unit) -> float:
    if not same_dimension(from_unit, to_unit):
        raise UnitError(f"cannot convert {from_unit} to {to_unit}: different dimensions")
    converted = _UREG.Quantity(value, from_unit).to(to_unit).magnitude
    return float(converted)


def dimensionless() -> pint.Unit:
    unit: pint.Unit = _UREG.dimensionless
    return unit
