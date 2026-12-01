# Statistical methods in the evaluation harness

Status: **Implemented and tested** (Phase 0.5-A). Source:
`eval/eie_eval/stats/`. Tests: `eval/tests/test_stats.py`.

The thresholds that use these methods (the accuracy bars, α ≥ 0.70, the
n < 30 small-sample rule and the ship rule) are **PROPOSED or OPEN** in
`AI_ARCHITECTURE.md` §3. The harness computes the numbers; it does not
apply any unapproved threshold as a pass or fail.

## 1. Accuracy and its intervals

Accuracy for a group = correct ÷ scored, where *scored* leaves out answers
waiting for human grading and failed calls. Unparseable answers stay in
*scored*: they are not correct, but they are counted in their own column.
Every accuracy is reported with its `n` and two 95 % intervals:

- **Wilson score interval** (two-sided). With z the normal quantile and
  p̂ = k/n: centre = (p̂ + z²/2n) / (1 + z²/n), half-width =
  z·√(p̂(1−p̂)/n + z²/4n²) / (1 + z²/n). `n = 0` gives [0, 1].
- **Clopper–Pearson (exact) interval.** Lower = Beta⁻¹(α/2; k, n−k+1),
  upper = Beta⁻¹(1−α/2; k+1, n−k), with lower = 0 when k = 0 and upper = 1
  when k = n. `sides="upper"` gives a one-sided upper bound with all of α in
  the upper tail.

Groups with fewer scored items than `small_sample_threshold` (default 30, a
PROPOSED rule) are flagged in the report, and are not hidden.

## 2. Sample size for an error-rate target

To show that a verified-answer error rate is at most a target t (0.5 % in
the plan), the observed errors k in n checked answers must give a
Clopper–Pearson upper bound ≤ t. `required_n(k, t)` finds the smallest such
n, by doubling and then binary search. At t = 0.5 % and 95 % confidence it
gives:

| Errors allowed | Two-sided | One-sided upper |
|---|---|---|
| 0 | 736 | 598 |
| 1 | 1,113 | 947 |
| 2 | 1,443 | 1,258 |

These match the tables in the Phase 0.5 plan. Run
`python -m eie_eval sample-size` to print them.

## 3. Comparing two models on the same items

- **Exact McNemar test.** With b items only the first model got right and c
  only the second got right, p = min(1, 2·P(X ≤ min(b, c))) for
  X ~ Binomial(b + c, ½). If b + c = 0, p = 1.
- **Paired bootstrap.** Items are resampled with replacement, keeping each
  item's pair of results together, and the 2.5th and 97.5th percentiles of
  the mean difference form the interval (percentile method, 10,000 resamples
  by default). It is seeded, so the same seed always gives the same interval.

`python -m eie_eval compare RUN_A RUN_B` prints both per track, using only
items scored in both runs.

## 4. Agreement between reviewers

**Krippendorff's α**, nominal or interval level, from the coincidence
matrix: α = 1 − D_o / D_e, where D_o is the observed disagreement and D_e
the disagreement expected by chance. Items rated by fewer than two raters
are left out, as Krippendorff specifies. Missing ratings are allowed. α is
undefined (an error) when every rating is the same value.

## 5. How the code is checked

| Check | Reference | Precision |
|---|---|---|
| Wilson and Clopper–Pearson for 81/263, 15/148, 0/20 and 1/29 | Newcombe (1998), *Statistics in Medicine* 17:857–872, Table I | The 4 decimal places published |
| Wilson bounds solve the score equation (p̂ − p)² = z²p(1−p)/n | Closed form | 1e-9 |
| Clopper–Pearson at k = 0 and k = n: 1 − (α/2)^(1/n) and (α/2)^(1/n) | Closed form | 1e-6 |
| Clopper–Pearson bounds hit tail probability α/2 exactly | Binomial CDF | 1e-6 |
| McNemar p-values | Exact fractions, for example b = 1, c = 6 gives 16/128 | 1e-12 |
| Krippendorff's α worked example (nominal 0.743, interval 0.849) | Krippendorff (2011), "Computing Krippendorff's Alpha-Reliability" | The 3 decimal places published |
| Krippendorff's α on a small hand-worked case: 8/15 | Hand computation | 1e-12 |
| Sample-size tables above | Phase 0.5 plan | Exact integers |

The plan's acceptance criterion asks for agreement with reference values to
within 1e-6. Where a published source gives fewer decimal places (Newcombe:
4, Krippendorff: 3), the test matches every published digit, and the same
methods are also checked against exact closed forms to 1e-6 or better.
