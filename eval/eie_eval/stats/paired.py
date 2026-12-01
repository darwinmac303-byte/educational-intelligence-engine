"""Paired comparisons of two models on the same items."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from scipy.stats import binom


@dataclass(frozen=True)
class McNemarResult:
    b: int  # first correct, second wrong
    c: int  # first wrong, second correct
    p_value: float


def mcnemar_exact(first: Sequence[bool], second: Sequence[bool]) -> McNemarResult:
    """Exact (binomial) two-sided McNemar test on paired correct/incorrect results."""
    if len(first) != len(second):
        raise ValueError("paired samples must have the same length")
    b = sum(1 for x, y in zip(first, second, strict=True) if x and not y)
    c = sum(1 for x, y in zip(first, second, strict=True) if y and not x)
    return McNemarResult(b=b, c=c, p_value=mcnemar_p(b, c))


def mcnemar_p(b: int, c: int) -> float:
    n = b + c
    if n == 0:
        return 1.0
    return float(min(1.0, 2 * binom.cdf(min(b, c), n, 0.5)))


@dataclass(frozen=True)
class BootstrapResult:
    difference: float  # mean(first) - mean(second)
    lower: float
    upper: float
    resamples: int


def paired_bootstrap(
    first: Sequence[float],
    second: Sequence[float],
    *,
    seed: int,
    resamples: int = 10_000,
    confidence: float = 0.95,
) -> BootstrapResult:
    """Percentile bootstrap interval for the mean paired difference.

    Items are resampled together, so both models always see the same items.
    The same seed always gives the same interval.
    """
    a = np.asarray(first, dtype=float)
    b = np.asarray(second, dtype=float)
    if a.shape != b.shape or a.ndim != 1 or a.size == 0:
        raise ValueError("need two non-empty paired samples of the same length")
    if resamples < 1 or not 0 < confidence < 1:
        raise ValueError("invalid resamples or confidence")
    differences = a - b
    rng = np.random.default_rng(seed)
    indices = rng.integers(0, differences.size, size=(resamples, differences.size))
    means = differences[indices].mean(axis=1)
    tail = (1 - confidence) / 2 * 100
    lower, upper = np.percentile(means, [tail, 100 - tail])
    return BootstrapResult(
        difference=float(differences.mean()),
        lower=float(lower),
        upper=float(upper),
        resamples=resamples,
    )
