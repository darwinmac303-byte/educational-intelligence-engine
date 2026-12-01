"""Statistics checked against published values and independent closed forms.

Reference sources:
* Newcombe RG (1998), "Two-sided confidence intervals for the single
  proportion", Statistics in Medicine 17:857-872, Table I (4 decimal places).
* Krippendorff K (2011), "Computing Krippendorff's Alpha-Reliability",
  worked example (3 decimal places).
Everything else is checked to 1e-6 or better against exact closed forms.
"""

from __future__ import annotations

import math
from fractions import Fraction

import pytest
from scipy.stats import binom, norm

from eie_eval.stats import (
    clopper_pearson,
    krippendorff_alpha,
    mcnemar_exact,
    mcnemar_p,
    paired_bootstrap,
    required_n,
    upper_bound,
    wilson,
)

NEWCOMBE = [
    # k, n, Wilson low, Wilson high, Clopper-Pearson low, Clopper-Pearson high
    (81, 263, 0.2553, 0.3662, 0.2527, 0.3676),
    (15, 148, 0.0624, 0.1605, 0.0578, 0.1617),
    (0, 20, 0.0000, 0.1611, 0.0000, 0.1684),
    (1, 29, 0.0061, 0.1718, 0.0009, 0.1776),
]


@pytest.mark.parametrize(("k", "n", "wl", "wh", "cl", "ch"), NEWCOMBE)
def test_intervals_match_newcombe_1998(
    k: int, n: int, wl: float, wh: float, cl: float, ch: float
) -> None:
    w, c = wilson(k, n), clopper_pearson(k, n)
    assert (round(w.lower, 4), round(w.upper, 4)) == (wl, wh)
    assert (round(c.lower, 4), round(c.upper, 4)) == (cl, ch)


@pytest.mark.parametrize(("k", "n"), [(0, 1), (3, 10), (17, 40), (40, 40), (5, 736), (250, 700)])
def test_wilson_bounds_solve_the_score_equation(k: int, n: int) -> None:
    z = float(norm.ppf(0.975))
    p_hat = k / n
    interval = wilson(k, n)
    for bound in (interval.lower, interval.upper):
        if 0 < bound < 1:
            assert (p_hat - bound) ** 2 == pytest.approx(z * z * bound * (1 - bound) / n, abs=1e-9)


@pytest.mark.parametrize("n", [1, 10, 40, 736, 1443])
def test_clopper_pearson_edges_closed_form(n: int) -> None:
    assert clopper_pearson(0, n).upper == pytest.approx(1 - 0.025 ** (1 / n), abs=1e-6)
    assert clopper_pearson(n, n).lower == pytest.approx(0.025 ** (1 / n), abs=1e-6)
    assert clopper_pearson(0, n, sides="upper").upper == pytest.approx(
        1 - 0.05 ** (1 / n), abs=1e-6
    )
    assert clopper_pearson(0, n).lower == 0.0 and clopper_pearson(n, n).upper == 1.0


@pytest.mark.parametrize(("k", "n"), [(1, 10), (7, 40), (12, 160), (2, 1443)])
def test_clopper_pearson_matches_binomial_tails(k: int, n: int) -> None:
    interval = clopper_pearson(k, n)
    assert float(binom.cdf(k, n, interval.upper)) == pytest.approx(0.025, abs=1e-6)
    assert float(binom.sf(k - 1, n, interval.lower)) == pytest.approx(0.025, abs=1e-6)


def test_interval_input_checks() -> None:
    assert wilson(0, 0).upper == 1.0 and clopper_pearson(0, 0).lower == 0.0
    with pytest.raises(ValueError):
        wilson(5, 4)
    with pytest.raises(ValueError):
        clopper_pearson(1, 2, confidence=1.0)


def test_sample_size_tables_from_the_plan() -> None:
    assert [required_n(k, 0.005) for k in (0, 1, 2)] == [736, 1113, 1443]
    assert [required_n(k, 0.005, sides="upper") for k in (0, 1, 2)] == [598, 947, 1258]
    for k, n in ((0, 736), (1, 1113), (2, 1443)):
        assert upper_bound(k, n) <= 0.005 < upper_bound(k, n - 1)


def test_sample_size_input_checks() -> None:
    with pytest.raises(ValueError):
        required_n(-1, 0.005)
    with pytest.raises(ValueError):
        required_n(0, 1.5)
    with pytest.raises(ValueError, match="search limit"):
        required_n(0, 1e-9, limit=1000)


def test_mcnemar_exact_values() -> None:
    assert mcnemar_p(1, 6) == pytest.approx(float(Fraction(16, 128)), abs=1e-12)
    assert mcnemar_p(0, 10) == pytest.approx(2 / 1024, abs=1e-12)
    assert mcnemar_p(5, 5) == 1.0
    assert mcnemar_p(0, 0) == 1.0
    result = mcnemar_exact([True, True, False, False], [True, False, True, True])
    assert (result.b, result.c) == (1, 2)
    with pytest.raises(ValueError):
        mcnemar_exact([True], [True, False])


def test_paired_bootstrap() -> None:
    a = [1.0] * 30 + [0.0] * 10
    b = [1.0] * 20 + [0.0] * 20
    first = paired_bootstrap(a, b, seed=11, resamples=2000)
    again = paired_bootstrap(a, b, seed=11, resamples=2000)
    assert first == again
    assert first.difference == pytest.approx(0.25, abs=1e-12)
    assert first.lower < 0.25 < first.upper
    same = paired_bootstrap(a, a, seed=1, resamples=200)
    assert same.lower == same.upper == same.difference == 0.0
    with pytest.raises(ValueError):
        paired_bootstrap([1.0], [1.0, 0.0], seed=1)
    with pytest.raises(ValueError):
        paired_bootstrap([1.0], [1.0], seed=1, resamples=0)


N = None
KRIPPENDORFF_2011 = [
    [1, 2, 3, 3, 2, 1, 4, 1, 2, N, N, N],
    [1, 2, 3, 3, 2, 2, 4, 1, 2, 5, N, 3],
    [N, 3, 3, 3, 2, 3, 4, 2, 2, 5, 1, N],
    [1, 2, 3, 3, 2, 4, 4, 1, 2, 5, 1, N],
]


def test_krippendorff_published_example() -> None:
    assert round(krippendorff_alpha(KRIPPENDORFF_2011, "nominal"), 3) == 0.743
    assert round(krippendorff_alpha(KRIPPENDORFF_2011, "interval"), 3) == 0.849


def test_krippendorff_exact_small_case() -> None:
    # Hand-worked: coincidences o11=2, o12=o21=1, o22=4; alpha = 1 - (2/8)/(30/56) = 8/15.
    ratings = [[1, 1, 2, 2], [1, 2, 2, 2]]
    assert krippendorff_alpha(ratings) == pytest.approx(8 / 15, abs=1e-12)
    assert krippendorff_alpha([[1, 2, 3], [1, 2, 3]]) == 1.0


def test_krippendorff_input_checks() -> None:
    with pytest.raises(ValueError, match="no raters"):
        krippendorff_alpha([])
    with pytest.raises(ValueError, match="same items"):
        krippendorff_alpha([[1, 2], [1]])
    with pytest.raises(ValueError, match="two or more"):
        krippendorff_alpha([[1, N], [N, 2]])
    with pytest.raises(ValueError, match="undefined"):
        krippendorff_alpha([[1, 1], [1, 1]])
    with pytest.raises(TypeError):
        krippendorff_alpha([["a", "b"], ["a", "a"]], "interval")
    assert math.isfinite(krippendorff_alpha([["a", "b", "a"], ["a", "b", "b"]]))
