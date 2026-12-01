"""How many verified answers are needed to show an error rate is below a target.

With ``k`` errors observed in ``n`` checked answers, the target is shown only
if the exact (Clopper–Pearson) upper bound is at or below it.
"""

from __future__ import annotations

from eie_eval.stats.intervals import Sides, clopper_pearson


def upper_bound(errors: int, n: int, confidence: float = 0.95, sides: Sides = "two") -> float:
    return clopper_pearson(errors, n, confidence, sides).upper


def required_n(
    max_errors: int,
    target: float,
    confidence: float = 0.95,
    sides: Sides = "two",
    limit: int = 100_000_000,
) -> int:
    """Smallest ``n`` whose upper bound with ``max_errors`` errors is <= ``target``."""
    if max_errors < 0 or not 0 < target < 1:
        raise ValueError("need max_errors >= 0 and 0 < target < 1")

    def ok(n: int) -> bool:
        return upper_bound(max_errors, n, confidence, sides) <= target

    low = max_errors + 1
    high = low
    while not ok(high):
        high *= 2
        if high > limit:
            raise ValueError("required sample size exceeds the search limit")
    while low < high:
        middle = (low + high) // 2
        if ok(middle):
            high = middle
        else:
            low = middle + 1
    return low
