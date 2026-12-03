# ADR-029 comparison, P1-M3 (215 problems)

Run on 2026-12-03 in a scratch folder. **nerdamer-prime is not an EIE
dependency** and nothing here installs it; the owner decides ADR-029.
Raw output: `results.json`. Script: `compare.mjs` (reproduce with the
commands at its top). Problems: `problems.mjs`.

## What was compared

1. **eie-in-house** — `src/server/engine/cas/` (`eie-cas/3`): rule-based
   derivatives, a small antiderivative table, adaptive Simpson quadrature
   cross-checked by Gauss–Legendre and a pole scan, exact polynomial
   expansion with roots to degree 6 (repeated roots resolved) and interval
   scans, numeric limits along two unrelated sequences, numeric equivalence
   with a domain-mismatch check. Derivatives and antiderivatives are
   self-checked; integrals, limits and roots are cross-checked numerically.
   These checks are numerical, not proofs: the engine can still be wrong on
   inputs outside this set, and EIE-04 must re-check every value it uses.
2. **nerdamer-prime 1.5.0** (MIT), used directly.
3. **nerdamer-prime + EIE checks** — the option ADR-029 asks about:
   nerdamer-prime proposes, and the answer is kept only if EIE's own
   checks accept it (derivative ≡ in-house derivative; derivative of the
   antiderivative ≡ integrand; definite integral = EIE quadrature; every
   root makes f vanish; limit = EIE numeric limit; "equal" confirmed by EIE
   equivalence). Otherwise it is an abstention.

## Method

- 215 problems written for EIE from the syllabus areas of the pilot formula
  library (calculus, algebra, kinematics and mole-concept expressions): 50
  derivatives, 40 antiderivatives, 30 definite integrals, 40 equations
  (real roots), 25 limits, 30 equivalence pairs (11 of them not
  equivalent). Original; not from any book or past paper.
- Every answer is checked **numerically with mathjs**, independently of
  both engines: derivatives against a central difference; antiderivatives
  by differentiating them back at 10 points on both sides of 0 where the
  integrand is real (complex-valued antiderivatives such as `log(x-1)` are
  accepted when the imaginary part is constant); roots as a set; definite
  integrals and limits against closed forms to 1e-6. A library's own
  claim is never trusted.
- **Wrong** = an answer that fails the check. **Abstained** = no answer,
  including unevaluated output (`diff(...)`, `limit(...)`) and NaN.
  **Wrongly equal** = a non-equivalent pair accepted as equal, the
  dangerous direction.

## Results

Final run after two independent code reviews (`eie-cas/3`). The reviews
found wrong in-house results on inputs outside this set: aliasing in
quadrature and limits, lost repeated roots, SI-scale coefficients rounded to
zero, close distinct roots merged, a small leading coefficient dropped.
Those cases were fixed with regression tests; other inputs outside this set
may still go wrong. The counts on this set are the same as for `eie-cas/1`.

| | Correct | Wrong | Wrongly equal | Abstained | Time (all 215) |
|---|---|---|---|---|---|
| eie-in-house | **188 / 215** | **0** | **0** | 27 | 162 ms |
| nerdamer-prime 1.5.0 | 195 / 215 | 6 | 1 | 14 | 1856 ms |
| nerdamer-prime + EIE checks | 190 / 215 | **0** | **0** | 25 | +132 ms (checks only) |
| In-house first, then gated nerdamer-prime | 210 / 215 | 0 | 0 | 5 | — |

Per category (correct / total):

| | Deriv. | Antideriv. | Definite | Solve | Limits | Equivalence |
|---|---|---|---|---|---|---|
| eie-in-house | 50/50 | 15/40 | 30/30 | 40/40 | 23/25 | 30/30 |
| nerdamer-prime | 48/50 | 38/40 | 29/30 | 40/40 | 21/25 | 19/30 |
| nerdamer-prime + EIE checks | 46/50 | 37/40 | 29/30 | 40/40 | 19/25 | 19/30 |

The last row of the first table is computed from the per-item failures:
only five items fail both (∫ 1/(x²+4x+5), ∫ tan x, ∫ 1/(x²+2x+2), and the
limits of x ln x and xˣ at 0⁺).

**nerdamer-prime's wrong answers** (all caught by the EIE checks):
d/dx √x·eˣ; ∫ 1/(x²+4x+5) and ∫ 1/(x²+2x+2) (returned a log, not an
arctan); ∫₀² √(4−x²) = 4π (true value π); limit of √(x²+x) − x at ∞ =
−∞ (true ½); and it accepted ln(x²) = 2 ln x on [−3, 3].

**False rejections by the EIE checks** (correct nerdamer answers
discarded): d/dx tan x and tanh 2x and ∫ tan x, because the EIE parser
has no `sec`/`sech`; two limits the in-house numeric limit cannot find.
These cost coverage, never correctness.

**Repeatability.** In one process, nerdamer-prime 1.5.0 returned different
output for some identical calls made a second time (for example an
unevaluated `integrate(...)` for ∫ x² eˣ on the second call). The harness
therefore makes each nerdamer-prime call once and the gated row judges
exactly those answers. A production adapter would need the same care
(fresh instance per call, or caching), and this is a point against adoption.

## Reading

- On this set the in-house engine gave **no wrong answer** and is about 10× faster;
  its gap is indefinite integration (25 of 40 abstained: integration by
  parts, substitution, partial fractions).
- nerdamer-prime covers most of that gap but is **not safe on its own**:
  7 of its 215 answers were wrong, including one wrongly-equal pair.
- Behind the EIE checks, nerdamer-prime's wrong answers all became
  abstentions on this set, and the combination answers 210 of 215.
  This is the evidence ADR-029 asked for ("adopt only if the evaluation
  supports it and the verifier independently catches incorrect results").
  **The decision is the owner's**; nothing is installed.

## Limits of this evaluation

- The problems and expected answers were written by Claude and checked
  numerically by script; **no human has reviewed them**. This is an
  engineering indicator, not human-reviewed evidence.
- Not blind: the in-house engine was developed alongside this set, and the
  independent review found wrong in-house results on inputs outside it
  (fixed, see above), so "0 wrong" describes this set, not the engine. One
  in-house bug found by the set itself was also fixed before the final run (free parameters
  such as `u0`, `a0` were not given values in the derivative self-check).
  The harness was also corrected for fairness after the first run:
  nerdamer-prime's roots are filtered to the stated interval (it has no
  interval argument), unevaluated output and NaN count as abstentions, and
  "simplify(a − b) ≠ 0" counts as undecided, not as "not equal".
- 215 problems in six categories cannot show behaviour on every syllabus
  expression. Timing is one wall-clock run on the cloud container's CPU.
