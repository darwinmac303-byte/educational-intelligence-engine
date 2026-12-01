"""Safe expression parsing and symbolic equivalence.

``parse_expression`` is a small recursive-descent parser. It accepts numbers,
``+ - * / ^ **``, parentheses, a fixed list of functions and constants, and
(optionally) named symbols. It builds SymPy objects directly and never calls
``eval``, ``exec``, ``sympify`` or ``parse_expr``, so text from a model cannot
run as code. Inputs are limited in length, nesting depth and exponent size.
"""

from __future__ import annotations

import math
import random
import re
from collections.abc import Callable, Collection

import sympy

from eie_eval.hashing import stable_int
from eie_eval.verifier import VerifierResult, mismatch, not_checkable, verified

MAX_LENGTH = 300
MAX_DEPTH = 40
MAX_EXPONENT = 64
MAX_DIGITS = 30

_FUNCTIONS: dict[str, Callable[[sympy.Expr], sympy.Expr]] = {
    "sin": sympy.sin,
    "cos": sympy.cos,
    "tan": sympy.tan,
    "asin": sympy.asin,
    "acos": sympy.acos,
    "atan": sympy.atan,
    "sinh": sympy.sinh,
    "cosh": sympy.cosh,
    "tanh": sympy.tanh,
    "exp": sympy.exp,
    "log": sympy.log,
    "ln": sympy.log,
    "sqrt": sympy.sqrt,
    "abs": sympy.Abs,
}
_CONSTANTS: dict[str, sympy.Expr] = {"pi": sympy.pi, "e": sympy.E}
_TOKEN = re.compile(
    r"\s*(?:(?P<num>(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)"
    r"|(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
    r"|(?P<op>\*\*|[-+*/^(),]))"
)


class ExpressionError(ValueError):
    pass


def _tokenise(text: str) -> list[tuple[str, str]]:
    tokens: list[tuple[str, str]] = []
    position = 0
    stripped = text.rstrip()
    while position < len(stripped):
        match = _TOKEN.match(stripped, position)
        if match is None or match.end() == position:
            raise ExpressionError(f"unexpected character at position {position}")
        kind = match.lastgroup
        assert kind is not None
        tokens.append((kind, match.group(kind)))
        position = match.end()
    return tokens


class _Parser:
    def __init__(self, text: str, symbols: Collection[str] | None) -> None:
        if len(text) > MAX_LENGTH:
            raise ExpressionError("expression is too long")
        self.tokens = _tokenise(text)
        self.pos = 0
        self.symbols = symbols
        self.depth = 0

    def parse(self) -> sympy.Expr:
        if not self.tokens:
            raise ExpressionError("empty expression")
        expr = self._sum()
        if self.pos != len(self.tokens):
            raise ExpressionError(f"unexpected {self.tokens[self.pos][1]!r}")
        return expr

    def _peek(self) -> tuple[str, str] | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def _take(self, value: str) -> bool:
        token = self._peek()
        if token is not None and token[0] == "op" and token[1] == value:
            self.pos += 1
            return True
        return False

    def _enter(self) -> None:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ExpressionError("expression is nested too deeply")

    def _sum(self) -> sympy.Expr:
        self._enter()
        expr = self._product()
        while True:
            if self._take("+"):
                expr = expr + self._product()
            elif self._take("-"):
                expr = expr - self._product()
            else:
                break
        self.depth -= 1
        return expr

    def _product(self) -> sympy.Expr:
        expr = self._unary()
        while True:
            if self._take("*"):
                expr = expr * self._unary()
            elif self._take("/"):
                divisor = self._unary()
                if divisor == 0:
                    raise ExpressionError("division by zero")
                expr = expr / divisor
            else:
                token = self._peek()
                # Implicit multiplication, e.g. "2sqrt(3)" or "3(x+1)", but never "2 3".
                if token is not None and (token[0] == "name" or token == ("op", "(")):
                    expr = expr * self._unary()
                else:
                    break
        return expr

    def _unary(self) -> sympy.Expr:
        if self._take("-"):
            self._enter()
            value = -self._unary()
            self.depth -= 1
            return value
        if self._take("+"):
            return self._unary()
        return self._power()

    def _power(self) -> sympy.Expr:
        base = self._atom()
        if self._take("^") or self._take("**"):
            self._enter()
            exponent = self._unary()
            self.depth -= 1
            if exponent.is_number and abs(float(exponent.evalf())) > MAX_EXPONENT:
                raise ExpressionError("exponent is too large")
            return sympy.Pow(base, exponent)
        return base

    def _atom(self) -> sympy.Expr:
        token = self._peek()
        if token is None:
            raise ExpressionError("expression ends too early")
        kind, value = token
        self.pos += 1
        if kind == "num":
            if len(value.replace(".", "")) > MAX_DIGITS:
                raise ExpressionError("number has too many digits")
            return sympy.Rational(value)
        if kind == "name":
            if value in _FUNCTIONS:
                if not self._take("("):
                    raise ExpressionError(f"{value} needs parentheses")
                argument = self._sum()
                if not self._take(")"):
                    raise ExpressionError("missing ')'")
                return _FUNCTIONS[value](argument)
            if value in _CONSTANTS:
                return _CONSTANTS[value]
            if self.symbols is not None and value not in self.symbols:
                raise ExpressionError(f"unknown name {value!r}")
            return sympy.Symbol(value, real=True)
        if value == "(":
            inner = self._sum()
            if not self._take(")"):
                raise ExpressionError("missing ')'")
            return inner
        raise ExpressionError(f"unexpected {value!r}")


def parse_expression(text: str, symbols: Collection[str] | None = None) -> sympy.Expr:
    """Parse ``text`` safely. ``symbols=None`` allows any name as a symbol;
    an empty collection allows none (numbers, functions and constants only)."""
    return _Parser(text, symbols).parse()


def _magnitude(value: sympy.Expr) -> float | None:
    number = complex(value.evalf(30))
    if abs(number.imag) > 1e-20:
        return None
    return number.real


def equivalent(
    candidate: str, reference: str, symbols: Collection[str] | None = None, points: int = 6
) -> VerifierResult:
    """Decide whether two expressions are equal.

    Spot checks at seeded random points can prove a *mismatch*. Only an exact
    symbolic simplification to zero can give *verified*; agreeing spot checks
    alone give *not_checkable*.
    """
    check = "symbolic"
    try:
        cand = parse_expression(candidate, symbols)
        ref = parse_expression(reference, symbols)
    except ExpressionError as exc:
        return not_checkable(check, f"could not read expression: {exc}")
    difference = cand - ref
    free = sorted(difference.free_symbols, key=str)
    # Seeded spot-check points, not security: reruns pick the same points.
    rng = random.Random(stable_int(candidate, reference))  # noqa: S311
    for _ in range(points if free else 1):
        values = {s: sympy.Rational(rng.randint(5, 40), 10) for s in free}
        try:
            diff_value = _magnitude(difference.subs(values))
            ref_value = _magnitude(ref.subs(values))
        except (TypeError, ValueError, ZeroDivisionError):
            continue
        if diff_value is None or ref_value is None or math.isnan(diff_value):
            continue
        if abs(diff_value) > 1e-12 * (1 + abs(ref_value)):
            return mismatch(check, f"values differ at {values}")
    if sympy.simplify(difference) == 0:
        return verified(check, "difference simplifies to zero")
    return not_checkable(check, "could not prove the expressions equal")
