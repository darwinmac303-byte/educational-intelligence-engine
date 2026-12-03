# Symbolic algebra comparison spike (for ADR-029)

Run on 2026-12-03 in a scratch folder. **No library here is an EIE
dependency**; the owner has not approved one (Phase 1 decision 3).
Reproduce with the commands at the top of `spike.cjs`. Raw output:
`results-2026-12-03.json`.

## Method

43 small cases in six groups, written for this spike (not benchmark items,
not taken from any book):

- 8 derivatives, 10 indefinite integrals, 5 definite integrals,
  8 equations (real roots), 8 equivalence pairs (2 of them not equivalent),
  4 limits.
- Every answer is checked **numerically** with mathjs at five sample points
  (derivatives against a central finite difference; integrals by
  differentiating the returned antiderivative; roots as a set of real
  values; definite integrals and limits against known values to 1e-6). A
  library's own "true" is never trusted.
- Equivalence: the library's own simplify of `a - b` must give 0.
  "Wrongly equivalent" counts a non-equivalent pair accepted as equal, the
  dangerous direction for EIE.

Limits of this spike: 43 cases is a smoke test, not a benchmark; the
adapter code is mine and may under-report a library where its API differs
(two adapter bugs were found and fixed during the run: nerdamer 2's solver
result shape and the compute-engine's complex roots). Timing is one run on
the cloud container's CPU, wall clock for all cases together.

## Results

| Library (version, licence) | Deriv. | Indef. integral | Def. integral | Solve | Equiv. (wrongly equal) | Limits | Time, all cases | Load | Size on disk |
|---|---|---|---|---|---|---|---|---|---|
| mathjs 15.3.0, Apache-2.0 | 8/8 | none | none | none | 2/8 (0) | none | 107 ms | 319 ms | 18 MB |
| nerdamer 2.1.0, Apache-2.0 | 8/8 | 10/10 | 5/5 | 8/8 | 6/8 (0) | 3/4 | 389 ms | 45 ms | 8.7 MB |
| nerdamer-prime 1.5.0, MIT | 8/8 | 9/10 | 5/5 | 8/8 | 8/8 (0) | 3/4 | 191 ms | 22 ms | 3.1 MB |
| algebrite 1.4.0, MIT | 8/8 | 6/10 | 1/5 | 6/8 | 6/8 (0) | none | 1032 ms | 19 ms | 3.1 MB |
| @cortex-js/compute-engine 0.210.1, MIT | 8/8 | 10/10 | 5/5 | 8/8 | 4/8 (0) | 4/4 | 887 ms | 204 ms | 31 MB |

Notes on the misses:

- `log(x^2) = 2 log(x)` holds only for x > 0. nerdamer-prime accepted it;
  the others did not. Whether that is right depends on the domain, which is
  why EIE-04 must check equivalence numerically over the stated domain,
  including negative sample points, and never take a CAS's word.
- `(x^2-1)/(x-1) = x + 1` also holds only for x ≠ 1; compute-engine
  declined it.
- No library accepted a pair that is false everywhere (`sqrt(x^2) = x`,
  `(x+2)^3 = x^3 + 8`).

## Maintenance signals (npm registry, 2026-12-03)

| Library | Releases in the last 12 months | Maintainers | Runtime dependencies | Note |
|---|---|---|---|---|
| mathjs | 4 | 2 | 9 | Mature numeric library; symbolic part limited to simplify and derivative |
| nerdamer | 6 | 2 | 1 | Version 2 is a TypeScript rewrite released 2026-11; licence changed from MIT (1.x) to Apache-2.0; its own guide warns of behaviour changes |
| nerdamer-prime | 3 | 1 | 2 | Maintained fork of nerdamer 1.x |
| algebrite | 0 | 1 | 1 | No release since 2021-04 |
| compute-engine | 273 | 1 | 2 | Very active, pre-1.0 (0.x), frequent breaking changes likely |

Excluded before testing: giac (GPL-3.0+, incompatible with a closed-source
product without legal review) and SymPy through Pyodide (Python outside
`eval/` is not approved, ADR-008; about 14 MB runtime plus packages).
