"""Inter-rater agreement: Krippendorff's alpha.

Input is one row per rater (coder) and one column per item (unit); ``None``
marks a missing rating. Items rated by fewer than two raters are ignored, as
Krippendorff specifies. The alpha >= 0.70 acceptance line is PROPOSED
(``AI_ARCHITECTURE.md`` §3) and is not applied here.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Hashable, Sequence
from typing import Literal

Level = Literal["nominal", "interval"]


def _distance(a: Hashable, b: Hashable, level: Level) -> float:
    if level == "nominal":
        return 0.0 if a == b else 1.0
    if not isinstance(a, int | float) or not isinstance(b, int | float):
        raise TypeError("interval alpha needs numeric ratings")
    return float(a - b) ** 2


def krippendorff_alpha(
    ratings: Sequence[Sequence[Hashable | None]], level: Level = "nominal"
) -> float:
    if not ratings:
        raise ValueError("no raters")
    units = len(ratings[0])
    if any(len(row) != units for row in ratings):
        raise ValueError("every rater row must cover the same items")
    coincidences: dict[tuple[Hashable, Hashable], float] = defaultdict(float)
    for unit in range(units):
        values = [row[unit] for row in ratings if row[unit] is not None]
        m = len(values)
        if m < 2:
            continue
        for i, first in enumerate(values):
            for j, second in enumerate(values):
                if i != j:
                    coincidences[(first, second)] += 1.0 / (m - 1)
    if not coincidences:
        raise ValueError("no item has two or more ratings")
    totals: dict[Hashable, float] = defaultdict(float)
    for (first, _), weight in coincidences.items():
        totals[first] += weight
    n = sum(totals.values())
    observed = sum(w * _distance(a, b, level) for (a, b), w in coincidences.items()) / n
    expected = sum(
        totals[a] * totals[b] * _distance(a, b, level) for a in totals for b in totals
    ) / (n * (n - 1))
    if expected == 0:
        raise ValueError("alpha is undefined when every rating is the same value")
    return 1.0 - observed / expected
