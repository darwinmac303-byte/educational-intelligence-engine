"""Confidence intervals for a proportion (k successes out of n)."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

from scipy.stats import beta, norm

Sides = Literal["two", "upper"]


@dataclass(frozen=True)
class Interval:
    lower: float
    upper: float


def _check(k: int, n: int, confidence: float) -> None:
    if n < 0 or k < 0 or k > n:
        raise ValueError(f"need 0 <= k <= n, got k={k}, n={n}")
    if not 0 < confidence < 1:
        raise ValueError("confidence must be between 0 and 1")


def wilson(k: int, n: int, confidence: float = 0.95) -> Interval:
    """Wilson score interval (two-sided). ``n = 0`` gives the uninformative [0, 1]."""
    _check(k, n, confidence)
    if n == 0:
        return Interval(0.0, 1.0)
    z = float(norm.ppf(1 - (1 - confidence) / 2))
    p = k / n
    denominator = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denominator
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denominator
    return Interval(max(0.0, centre - half), min(1.0, centre + half))


def clopper_pearson(k: int, n: int, confidence: float = 0.95, sides: Sides = "two") -> Interval:
    """Exact (Clopper–Pearson) interval.

    ``sides="two"`` splits the error equally between both tails.
    ``sides="upper"`` gives a one-sided upper bound (lower is 0).
    """
    _check(k, n, confidence)
    if n == 0:
        return Interval(0.0, 1.0)
    alpha = 1 - confidence
    tail = alpha / 2 if sides == "two" else alpha
    upper = 1.0 if k == n else float(beta.ppf(1 - tail, k + 1, n - k))
    if sides == "upper":
        return Interval(0.0, upper)
    lower = 0.0 if k == 0 else float(beta.ppf(tail, k, n - k + 1))
    return Interval(lower, upper)
