"""Numeric, unit and MCQ-consistency checks."""

from __future__ import annotations

import re
from collections.abc import Sequence

import pint

from eie_eval.schema.item import NumericKey, Option
from eie_eval.scoring.numeric import parse_quantity, within_tolerance
from eie_eval.verifier import VerifierResult, mismatch, not_checkable, verified
from eie_eval.verifier.symbolic import ExpressionError, equivalent, parse_expression
from eie_eval.verifier.units import (
    UnitError,
    convert,
    dimensionless,
    is_dimensionless,
    parse_unit,
    same_dimension,
)

_PLAIN_NUMBER = re.compile(r"^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$")


def _read(candidate: str) -> tuple[float, str | None, bool] | None:
    """(value, unit text, is_exact_expression) or ``None`` if unreadable."""
    try:
        expr = parse_expression(candidate, symbols=())
    except ExpressionError:
        expr = None
    if expr is not None and expr.is_number:
        value = complex(expr.evalf(30))
        if value.imag != 0:
            return None
        exact = not _PLAIN_NUMBER.match(candidate) and "." not in candidate
        return value.real, None, exact
    quantity = parse_quantity(candidate)
    if quantity is None:
        return None
    return quantity[0], quantity[1], False


def _to_reference_unit(
    value: float, unit_text: str | None, key: NumericKey
) -> tuple[float, VerifierResult | None]:
    check = "units"
    if key.unit:
        if unit_text is None:
            return value, not_checkable(check, "no unit given, so the dimension cannot be checked")
        try:
            given, wanted = parse_unit(unit_text), parse_unit(key.unit)
        except UnitError as exc:
            return value, not_checkable(check, str(exc))
        if not same_dimension(given, wanted):
            return value, mismatch(check, f"{unit_text} has a different dimension from {key.unit}")
        return convert(value, given, wanted), None
    if unit_text is None:
        return value, None
    try:
        given = parse_unit(unit_text)
    except UnitError as exc:
        return value, not_checkable(check, str(exc))
    if not is_dimensionless(given):
        return value, mismatch(check, f"a unit ({unit_text}) was given for a dimensionless answer")
    return convert(value, given, dimensionless()), None


def verify_numeric(candidate: str, key: NumericKey) -> VerifierResult:
    read = _read(candidate)
    if read is None:
        return not_checkable("numeric", "could not read a number")
    value, unit_text, exact = read
    value, problem = _to_reference_unit(value, unit_text, key)
    if problem is not None:
        return problem
    if exact and key.exact:
        result = equivalent(candidate, key.exact, symbols=())
        if result.outcome.value != "not_checkable":
            return result
    if within_tolerance(value, key.value, key):
        return verified("numeric", "within the answer key's tolerance")
    return mismatch("numeric", f"{value:.6g} differs from {key.value:.6g}")


def verify_integer(candidate: str, key: int) -> VerifierResult:
    quantity = parse_quantity(candidate)
    if quantity is None or quantity[1] is not None:
        return not_checkable("integer", "could not read a whole number")
    value = quantity[0]
    if value.is_integer() and int(value) == key:
        return verified("integer", "equal")
    return mismatch("integer", f"{value:g} differs from {key}")


def _option_quantities(
    options: Sequence[Option], unit: pint.Unit | None
) -> dict[str, float] | None:
    values: dict[str, float] = {}
    for option in options:
        quantity = parse_quantity(option.text)
        if quantity is None:
            return None
        number, unit_text = quantity
        if (unit_text is None) != (unit is None):
            return None
        if unit is not None and unit_text is not None:
            try:
                number = convert(number, parse_unit(unit_text), unit)
            except UnitError:
                return None
        values[option.label] = number
    return values


def verify_mcq_consistency(
    selected: Sequence[str], options: Sequence[Option], stated_value: str | None
) -> VerifierResult:
    """Check that the chosen option equals the value the model says it computed.

    This checks the answer's internal consistency only; it does not replace
    the answer key.
    """
    check = "mcq_consistency"
    if stated_value is None:
        return not_checkable(check, "no 'Value:' line to compare with")
    if len(selected) != 1:
        return not_checkable(check, "needs exactly one chosen option")
    quantity = parse_quantity(stated_value)
    if quantity is None:
        return not_checkable(check, "could not read the stated value")
    value, unit_text = quantity
    try:
        unit = parse_unit(unit_text) if unit_text else None
    except UnitError as exc:
        return not_checkable(check, str(exc))
    option_values = _option_quantities(options, unit)
    if option_values is None:
        return not_checkable(check, "options are not comparable numbers")
    matches = sorted(
        label
        for label, number in option_values.items()
        if abs(number - value) <= max(1e-12, 1e-6 * abs(value))
    )
    if selected[0] not in matches:
        return mismatch(
            check, f"option {selected[0]} does not equal the stated value {stated_value}"
        )
    if len(matches) == 1:
        return verified(check, "the chosen option equals the stated value")
    return not_checkable(check, "several options equal the stated value")
