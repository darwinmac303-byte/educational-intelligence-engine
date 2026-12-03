# P1-M3 report: EIE-03 solver core and the ADR-029 comparison

Date: 2026-12-03. Milestone P1-M3 of `docs/PHASE1_APPROVAL.md` §5 (ADR-030).

**Status: Implemented, tested (engineering).** The EIE-03 release gate
(wrong among answered ≤ 1 %, `PHASE1_APPROVAL.md` §2) is **not met** and
cannot be claimed: every set here was written and keyed by agents, and no
human has reviewed them. **No answer is shown as correct**: the solver
produces an unverified SolutionGraph; only EIE-04 (P1-M4) can give a
verdict, and `showableAsCorrect` is false for every QR in both runs.

ADR-029 stays **Proposed**; nerdamer-prime is **not** installed.

## What was built

| Part | Where |
|---|---|
| Symbolic interface `SymbolicEngine` and in-house engine `eie-cas/1`: rule-based derivatives (self-checked against finite differences), table antiderivatives (checked by differentiating back), adaptive Simpson quadrature, polynomial roots to degree 6 plus interval scans, numeric limits by extrapolation, numeric equivalence with a domain-mismatch check. Every operation returns a result or an abstention with a reason | `src/server/engine/cas/` |
| ADR-029 comparison: 215 original problems, harness, raw results | `docs/research/cas-comparison-p1m3/` |
| EIE-03 solver `eie-03/1`: binds EIE-01 quantities and the target to formula variables (symbol, dimension, nearby words, "from rest"/"comes to rest", Δ-symbols), forward-chains over the formula library (direct evaluation first, then a formula solved for another variable when exactly one root lies in the variable's domain), tries every reading of ambiguous quantities and answers only if all feasible readings agree; builds a SolutionGraph with Knowledge Layer refs and validity assumptions | `src/server/engine/solver/solver.ts` |
| QR contract extension: a formula node may carry `equation` (root = node value) instead of `expr`, for a formula solved for one of its inputs; EIE-04 checks it by back-substitution. Validated by `validateGraph` | `src/server/engine/qr/types.ts`, `invariants.ts` |
| Scoring and evaluation script (blind mode prints aggregates only, decided before parsing) | `src/server/engine/solver/score.ts`, `scripts/evaluate-solver.ts` (`npm run eval:solver`) |
| Development set: 40 original items, written and keyed by the solver's author | `eval/engine/solver-dev-v1.yaml` (SHA-256 `53d12ed2…`) |
| Held-out set: 40 original items written and keyed (by script) by a separate agent that never saw the solver or the dev set | `eval/engine/solver-heldout-v1.yaml` (SHA-256 `3ff3e3d0…`, `blind: true`) |
| Tests: 28 CAS, 12 solver and scoring, 1 new contract test | `src/server/engine/cas/cas.test.ts`, `solver/solver.test.ts`, `qr/invariants.test.ts` |

## ADR-029 comparison (215 problems)

Every answer checked numerically with mathjs, independently of both engines.
Details, failures and limits: `docs/research/cas-comparison-p1m3/README.md`.

| | Correct | Wrong | Wrongly equal | Abstained | Time |
|---|---|---|---|---|---|
| In-house `eie-cas/1` | 188 | **0** | **0** | 27 | 90 ms |
| nerdamer-prime 1.5.0 alone | 195 | 6 | 1 | 14 | 2034 ms |
| nerdamer-prime behind EIE's checks | 190 | **0** | **0** | 25 | 1770 ms |
| In-house first, then gated nerdamer-prime | 210 | 0 | 0 | 5 | — |

The in-house gap is indefinite integration (15 of 40). nerdamer-prime is
not safe alone (wrong derivative of √x·eˣ, two wrong arctan-type
integrals, ∫₀² √(4−x²) = 4π, a wrong limit, ln(x²) = 2 ln x accepted), but
EIE's checks turned each of those into an abstention. Recommendation for
the owner (ADR-029): keep in-house as the default; adopt nerdamer-prime
only as a checked fallback if more coverage is wanted. The problems were
written by Claude and not human-reviewed; the in-house engine was built
alongside them (one in-house bug they exposed was fixed before the final
run), so this is an engineering indicator, not a blind result.

## Solver results

**Held-out set, run once at the frozen commit `4415d18`** (aggregates only;
result file `eval/engine/results/solver-heldout-v1-4415d18.json`):

| Track | Items | Answerable | Correct | Wrong | Abstained | Should have abstained | Correctly abstained |
|---|---|---|---|---|---|---|---|
| CBSE | 12 | 10 | 6 | 0 | 4 | 1 | 1 |
| JEE Main | 12 | 10 | 7 | 0 | 3 | 0 | 2 |
| JEE Advanced | 4 | 3 | 2 | 0 | 1 | 0 | 1 |
| NEET UG | 12 | 9 | 8 | 0 | 1 | 0 | 3 |
| **All** | 40 | 32 | **23** (72 %) | **0** | 9 | **1** | 7 |

Abstention reasons: no plan 8, target not in the library 3, conflicting
values 2, target ambiguous 2, readings disagree 1. Answers shown as
correct: **0**.

Of the 24 answers given, 23 agree with the key; one CBSE answer was given
where the key says the solver should abstain. Counted as a wrong answer,
that is 1 of 24 (4.2 %), above the ≤ 1 % gate; with 24 answers no rate this
low could be shown anyway. The item has not been inspected (held-out), so
whether the key or the solver is at fault is not known; a human reviewer
must decide.

**Development set** (tuned against, not evidence; at `4415d18`): 29 of 30
answerable correct, 0 wrong, 1 abstained ("retardation" is not mapped to
acceleration, deliberately: its sign convention differs), 10 of 10
correct abstentions. One dev key was corrected after the first run (d38:
"for the first time" makes t = 2 s determinate; it had been keyed as
abstain). Dev-driven fixes before freezing: Δ-symbols, word cues taking
priority over numbers, subscripted library symbols (R → R_g).

## Known limits

- The pilot library has 16 formulas; anything outside it abstains.
- `v` is one variable for velocity (v = u + at) and speed (v = √(u² + 2as));
  a route through the square root takes the positive root. EIE-04 must
  check signs; a later library version should separate them.
- If the question does not give g, the solver uses standard gravity
  9.80665 m/s² from the constants store and records it as a constant node;
  a key using 9.8 still agrees within 1 %.
- Binding by nearby words is heuristic; ambiguity is handled by trying all
  readings and abstaining when they disagree, which costs coverage.
- Mathematics coverage is limited to the two pilot formulas; equations and
  calculus questions stated as expressions are not yet routed to the CAS.

## Checks run

`npm run check:quick` (guardrails, data validation, seeds, typecheck, lint,
format, unit tests): all PASS at the commit of this report. Integration and
guardrail test results are in the PR.

## Owner decisions requested

1. ADR-029: in-house only, or in-house plus nerdamer-prime 1.5.0 as a
   checked fallback (numbers above).
2. Nothing else new; earlier pending items stand.
