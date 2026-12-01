from __future__ import annotations

import ast
from pathlib import Path
from typing import Any

import pytest
import yaml

import eie_eval.verifier as verifier_pkg
from eie_eval.schema.item import NumericKey, Option, load_item_set
from eie_eval.verifier import VerifierOutcome, VerifierResult
from eie_eval.verifier.check import verify_response
from eie_eval.verifier.numeric import verify_integer, verify_mcq_consistency, verify_numeric
from eie_eval.verifier.symbolic import (
    MAX_DEPTH,
    MAX_LENGTH,
    ExpressionError,
    equivalent,
    parse_expression,
)
from eie_eval.verifier.units import UnitError, convert, parse_unit
from tests.conftest import FIXTURES, ITEMS

CASES = yaml.safe_load((FIXTURES / "verifier-cases.yaml").read_text(encoding="utf-8"))


def _options(texts: list[str]) -> list[Option]:
    return [Option(label="ABCD"[i], text=t) for i, t in enumerate(texts)]


def run_case(kind: str, case: dict[str, Any]) -> VerifierResult:
    if kind == "numeric":
        return verify_numeric(case["answer"], NumericKey.model_validate(case["key"]))
    if kind == "integer":
        return verify_integer(case["answer"], case["key"])
    if kind == "symbolic":
        return equivalent(case["answer"], case["reference"])
    return verify_mcq_consistency((case["selected"],), _options(case["options"]), case["value"])


WRONG = [(kind, case) for kind, cases in CASES["known_wrong"].items() for case in cases]
RIGHT = [(kind, case) for kind, cases in CASES["known_right"].items() for case in cases]


@pytest.mark.parametrize(("kind", "case"), WRONG, ids=lambda v: str(v)[:60])
def test_known_wrong_answers_are_never_verified(kind: str, case: dict[str, Any]) -> None:
    result = run_case(kind, case)
    assert result.outcome is not VerifierOutcome.VERIFIED
    assert result.outcome.value == case["expect"], result.detail


@pytest.mark.parametrize(("kind", "case"), RIGHT, ids=lambda v: str(v)[:60])
def test_known_right_answers_are_verified(kind: str, case: dict[str, Any]) -> None:
    result = run_case(kind, case)
    assert result.outcome is VerifierOutcome.VERIFIED, result.detail


def test_zero_false_accepts_summary() -> None:
    false_accepts = [c for k, c in WRONG if run_case(k, c).outcome is VerifierOutcome.VERIFIED]
    assert len(WRONG) >= 40
    assert false_accepts == []


@pytest.mark.parametrize(
    "text",
    [
        "__import__('os')",
        "os.system('ls')",
        "x; y",
        "lambda: 1",
        "[1, 2]",
        "2 3",
        "sin x",
        "sqrt(4",
        "(1 + 2",
        "1 +",
        "",
        "1/0",
        "2^1000",
        "10^10^10",
        "1" * 40,
        "x" * (MAX_LENGTH + 1),
        "(" * (MAX_DEPTH + 2) + "1" + ")" * (MAX_DEPTH + 2),
        "-" * (MAX_DEPTH + 2) + "1",
        "1 , 2",
        ")",
    ],
)
def test_parser_rejects_unsafe_or_malformed_input(text: str) -> None:
    with pytest.raises(ExpressionError):
        parse_expression(text)


def test_parser_symbol_whitelist_and_constants() -> None:
    assert parse_expression("2pi + e", symbols=()).is_number
    with pytest.raises(ExpressionError, match="unknown name"):
        parse_expression("x + 1", symbols=())
    assert str(parse_expression("x + 1", symbols=("x",))) == "x + 1"
    assert parse_expression("+3 - -2") == 5
    assert parse_expression("2^-1") == parse_expression("1/2")
    assert parse_expression("-2^2") == -4


def test_equivalence_edge_cases() -> None:
    assert equivalent("sqrt(x^2)", "abs(x)").outcome is VerifierOutcome.VERIFIED
    assert equivalent("(", "x").outcome is VerifierOutcome.NOT_CHECKABLE
    # With no spot checks at all, only the exact proof can verify.
    assert equivalent("x", "x + 0", points=0).outcome is VerifierOutcome.VERIFIED
    # Spot checks that agree (difference below 1e-12) without an exact proof stay
    # not_checkable: never verified.
    assert equivalent("log(x)", "log(x) + 0.0000000000001").outcome is VerifierOutcome.NOT_CHECKABLE
    assert equivalent("sqrt(-1 - x^2)", "2").outcome in (
        VerifierOutcome.MISMATCH,
        VerifierOutcome.NOT_CHECKABLE,
    )


def test_units() -> None:
    assert convert(1.0, parse_unit("km"), parse_unit("m")) == pytest.approx(1000.0)
    assert parse_unit("kJ mol^-1") == parse_unit("kJ/mol")
    assert parse_unit("µm") == parse_unit("um")
    with pytest.raises(UnitError, match="not allowed"):
        parse_unit("m; import os")
    with pytest.raises(UnitError, match="unknown unit"):
        parse_unit("blorp")
    with pytest.raises(UnitError, match="plain unit"):
        parse_unit("2 m")
    with pytest.raises(UnitError, match="different dimensions"):
        convert(1.0, parse_unit("m"), parse_unit("s"))


def test_integer_and_mcq_edges() -> None:
    assert verify_integer("42", 42).outcome is VerifierOutcome.VERIFIED
    assert (
        verify_mcq_consistency(("A", "B"), _options(["1", "2"]), "1").outcome
        is VerifierOutcome.NOT_CHECKABLE
    )
    assert (
        verify_mcq_consistency(("A",), _options(["1", "2"]), "one").outcome
        is VerifierOutcome.NOT_CHECKABLE
    )
    assert (
        verify_mcq_consistency(("A",), _options(["1 m", "2 m"]), "1 blorp").outcome
        is VerifierOutcome.NOT_CHECKABLE
    )
    assert (
        verify_mcq_consistency(("A",), _options(["1 m", "2 blorp"]), "1 m").outcome
        is VerifierOutcome.NOT_CHECKABLE
    )


def test_verify_numeric_reads_complex_and_unit_edge_cases() -> None:
    key = NumericKey(value=2.0, abs_tol=0.01)
    assert verify_numeric("sqrt(-4)", key).outcome is VerifierOutcome.NOT_CHECKABLE
    assert verify_numeric("2 rad", key).outcome is VerifierOutcome.VERIFIED
    assert verify_numeric("2 blorp", key).outcome is VerifierOutcome.NOT_CHECKABLE
    unit_key = NumericKey(value=2.0, unit="m", abs_tol=0.01)
    assert verify_numeric("2 m", unit_key).outcome is VerifierOutcome.VERIFIED


def test_verify_response_dispatch() -> None:
    items = {i.question_type: i for i in load_item_set(ITEMS).items if i.track == "neet"}
    assert verify_response(items["descriptive"], "x", "x") is None
    assert verify_response(items["numeric"], None, "") is None
    multi = verify_response(items["mcq_multi"], "A", "Answer: A")
    assert multi is not None and multi.outcome is VerifierOutcome.NOT_CHECKABLE
    single = items["mcq_single"]
    right = single.answer.options[0]  # type: ignore[index]
    text = f"Value: {next(o.text for o in single.options if o.label == right)}\nAnswer: {right}"
    result = verify_response(single, right, text)
    assert result is not None and result.outcome is VerifierOutcome.VERIFIED


FORBIDDEN_NAMES = {"eval", "exec", "compile", "__import__", "sympify", "parse_expr"}
FORBIDDEN_ATTRIBUTES = {"eval", "exec", "sympify", "parse_expr", "S"}  # sympy.S parses strings


def test_verifier_never_calls_eval_like_functions() -> None:
    package_dir = Path(verifier_pkg.__file__).parent
    for path in package_dir.glob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                func = node.func
                if isinstance(func, ast.Name):
                    assert func.id not in FORBIDDEN_NAMES, f"{path.name} calls {func.id}"
                elif isinstance(func, ast.Attribute):
                    assert func.attr not in FORBIDDEN_ATTRIBUTES, f"{path.name} calls .{func.attr}"
