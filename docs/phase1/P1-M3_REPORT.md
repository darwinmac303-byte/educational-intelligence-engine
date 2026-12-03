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
| Symbolic interface `SymbolicEngine` and in-house engine `eie-cas/3`: rule-based derivatives (self-checked against finite differences), table antiderivatives (checked by differentiating back), adaptive Simpson quadrature, polynomial roots to degree 6 plus interval scans, numeric limits by extrapolation, numeric equivalence with a domain-mismatch check. Every operation returns a result or an abstention with a reason | `src/server/engine/cas/` |
| ADR-029 comparison: 215 original problems, harness, raw results | `docs/research/cas-comparison-p1m3/` |
| EIE-03 solver `eie-03/4`: binds EIE-01 quantities and the target to formula variables (symbol, dimension, nearby words, "from rest"/"comes to rest", Δ-symbols), forward-chains over the formula library (direct evaluation first, then a formula solved for another variable when exactly one root lies in the variable's domain), tries every reading of ambiguous quantities and answers only if all feasible readings agree; builds a SolutionGraph with Knowledge Layer refs and validity assumptions | `src/server/engine/solver/solver.ts` |
| QR contract extension: a formula node may carry `equation` (root = node value) instead of `expr`, for a formula solved for one of its inputs; EIE-04 checks it by back-substitution. Validated by `validateGraph` | `src/server/engine/qr/types.ts`, `invariants.ts` |
| Scoring and evaluation script (blind mode prints aggregates only, decided before parsing) | `src/server/engine/solver/score.ts`, `scripts/evaluate-solver.ts` (`npm run eval:solver`) |
| Development set: 40 original items, written and keyed by the solver's author | `eval/engine/solver-dev-v1.yaml` (SHA-256 `53d12ed2…`) |
| Held-out set v1: 40 original items written and keyed (by script) by a separate agent that never saw the solver or the dev set | `eval/engine/solver-heldout-v1.yaml` (SHA-256 `3ff3e3d0…`, `blind: true`) |
| Held-out set v2: 60 original items, realistic wording and traps, by another independent agent | `eval/engine/solver-heldout-v2.yaml` (SHA-256 `b09db3d9…`, `blind: true`) |
| Tests: CAS, solver (incl. regression tests for every review finding) and scoring, 1 new contract test; 168 engine tests in all | `src/server/engine/cas/cas.test.ts`, `solver/solver.test.ts`, `qr/invariants.test.ts` |

## ADR-029 comparison (215 problems)

Every answer checked numerically with mathjs, independently of both engines.
Details, failures and limits: `docs/research/cas-comparison-p1m3/README.md`.

| | Correct | Wrong | Wrongly equal | Abstained | Time |
|---|---|---|---|---|---|
| In-house `eie-cas/3` | 188 | **0** | **0** | 27 | see README |
| nerdamer-prime 1.5.0 alone | 195 | 6 | 1 | 14 | 2034 ms |
| nerdamer-prime behind EIE's checks | 190 | **0** | **0** | 25 | 1770 ms |
| In-house first, then gated nerdamer-prime | 210 | 0 | 0 | 5 | — |

The in-house gap is indefinite integration (15 of 40). nerdamer-prime is
not safe alone (wrong derivative of √x·eˣ, two wrong arctan-type
integrals, ∫₀² √(4−x²) = 4π, a wrong limit, ln(x²) = 2 ln x accepted), but
EIE's checks turned each of those into an abstention. It also returned
different output for some repeated identical calls in one process. Recommendation for
the owner (ADR-029): keep in-house as the default; adopt nerdamer-prime
only as a checked fallback if more coverage is wanted. The problems were
written by Claude and not human-reviewed; the in-house engine was built
alongside them (one in-house bug they exposed was fixed before the final
run), so this is an engineering indicator, not a blind result.

## Solver results

Three independent measurements, each run once on a frozen commit, aggregates
only. All keys were written by agents (computed by script) and no human has
reviewed them: engineering indicators, not release-gate evidence.

**1. Held-out set v1 (40 items) on `eie-03/1` at `4415d18`**
(`eval/engine/results/solver-heldout-v1-4415d18.json`): 23 of 32 answerable
agreed with the key, 0 disagreed, 9 abstained; 1 answer given where the key
expects an abstention; 7 of 8 correct abstentions; 0 shown as correct.

**2. Independent code review of `eie-03/1`** (changes requested). The
reviewer, who wrote its own probes, found wrong answers returned as solved
on ordinary wording that v1 did not contain: "a car moving at 20 m/s … find
the final velocity" answered 10 m/s; SI-scale values (1.6e-19 J) rounded to
0 kg; a 120° launch angle gave a negative range; Earth's g used on the
Moon; one of two valid times picked through the square-root formula;
displacement reported as distance for a body that turns back. In the CAS:
aliased definite integrals and limits returned as results, and repeated
polynomial roots lost. These were fixed in `eie-03/2` / `eie-cas/2`, each
with a regression test.

**3. Held-out set v2 (60 items, written afterwards as a robustness test of
realistic wording and traps by an agent that saw neither the code nor the
review) on `eie-03/2` at `d240437`**
(`eval/engine/results/solver-heldout-v2-d240437.json`, set SHA-256 `b09db3d9…`):

| Track | Items | Answerable | Agree with key | Disagree | Abstained | Answered, key says abstain | Correctly abstained |
|---|---|---|---|---|---|---|---|
| CBSE | 18 | 13 | 7 | **2** | 4 | **1** | 4 |
| JEE Main | 18 | 13 | 8 | 0 | 5 | 0 | 5 |
| JEE Advanced | 6 | 5 | 2 | 0 | 3 | 0 | 1 |
| NEET UG | 18 | 13 | 8 | 0 | 5 | 0 | 5 |
| **All** | 60 | 44 | **25** (57 %) | **2** | 17 | **1** | 15 of 16 |

Abstention reasons: no plan 15, target ambiguous 8, out of domain 4, target
not in the library 3, readings disagree 1, distance vs displacement 1.
Answers shown as correct: **0**.

So on harder wording **3 of 28 answers given (11 %) do not agree with the
key**, all in CBSE. The items are held out and have not been inspected, so it
is not known whether the solver or the key is at fault in each case; that
needs a human reviewer. This is far from the ≤ 1 % gate and is why EIE-03
output must never reach a student without EIE-04's independent verdict
(P1-M4) and, for release, human-reviewed evidence. Both held-out sets are
now spent; the next solver change needs a new one.

**4. Eight further re-reviews.** The first confirmed every finding of step 2
fixed and found a new wrong-answer class that the "moving at" fix had
exposed: deceleration verbs ("decelerates at", "slows down at", "is
retarded at") kept a positive acceleration (525 m for a car that stops
after 100 m); also close distinct roots merged (CAS), a small real leading
coefficient dropped, and the projectile u ≥ 0 domain applied to all
kinematics. The second found that fixing the sign exposed a binding error
("moving with a velocity of 30 m/s" read as the final velocity, 187.5 m
instead of 112.5 m) and a false deceleration cue ("the brakes fail and it
accelerates at 2 m/s²" gave a = −2). Each case found was fixed in
`eie-03/4` / `eie-cas/3` with a regression test: deceleration is negated
only when the nearest motion word before the number is a deceleration
word; a bare "velocity" without an initial/final cue is tried as both u and
v (disagreement → abstain); domains apply per formula; wide root clusters
are reported incomplete; leading terms are dropped only as cancellation
noise. The third re-review found deceleration stated without a nearby
verb ("a uniform 2 m/s² deceleration", "opposite to its motion", "reduces
its speed at") still solved with a positive acceleration, and that two
regression tests this report claimed were missing. A fifth re-review found
"is losing speed", "speed decreasing" and "decreases its velocity" still
answered with +a. `eie-03/4` now uses a positive acceleration only when the
stem says the body speeds up ("accelerates", "speeds up") and nothing
signals slowing; otherwise it abstains (`acceleration_sign_unclear`), so a
new slowing phrasing becomes an abstention rather than a wrong answer. A sixth re-review found
accelerations given with a direction ("10 m/s² downward" for a ball thrown
up, "towards the south" for a car moving north) answered with +a; any
direction or projection word (up, down, backward, towards, north, thrown,
projected…) now also abstains. A seventh re-review showed that reading a bare "acceleration
of 2 m/s²" along the motion is wrong whenever the physics opposes it
(gravity on a rising ball, friction, an opposing field, reversal) in words
no list covers. For a body that is already moving, `eie-03/4` now uses a
positive acceleration only with a speeding-up verb ("accelerates", "speeds
up", "gains speed") or when the question uses signed values, and adds
opposing words (friction, resist, oppos, gravity, rises, skyward…) to the
cues. An eighth re-review found a
negative velocity reported as a "speed", and a ninth a negative
displacement as a "distance"; the solver now abstains on any negative value
asked as a magnitude.
These cost one dev answer (28 → 27 of 30, still 0 wrong), and the tests (bare velocity, "brakes
fail", six deceleration phrasings) are in `solver.test.ts`. Each review
round found a new class of wording the binding heuristics mishandle, so
further classes almost certainly remain.

**`eie-03/4` has not been measured on a held-out set**: v1 and v2 are both
spent. Whether the 3 held-out v2 disagreements involved deceleration wording
is not known (the set is not inspected); the next held-out set, with
human-reviewed keys where possible, comes with P1-M4.

**Development set** (tuned against, not evidence): `eie-03/2` at `d240437`
28 of 30 answerable correct, 0 wrong, 2 abstained, 10 of 10 correct
abstentions; final `eie-03/4` 27 of 30 correct, 0 wrong, 3 abstained. One dev key was corrected after the first run (d38: "for the
first time" makes t = 2 s determinate; it had been keyed as abstain);
`eie-03/2` now abstains on it.

## Known limits

- The pilot library has 16 formulas; anything outside it abstains.
- Binding quantities by nearby words is heuristic and is the main source of
  error (held-out v2 above). Ambiguity is handled by trying every reading
  and abstaining when they disagree, which costs coverage.
- `v` is one variable for velocity and speed; a value from v = √(u² + 2as)
  cannot feed another formula and is answered only when the question asks
  for speed or nothing decelerates.
- If an Earth question does not give g, standard gravity 9.80665 m/s² is
  used and recorded as a constant node; questions mentioning the Moon,
  another planet etc. never default to it.
- The CAS checks are numerical, not proofs.
- Mathematics coverage is limited to the two pilot formulas; equations and
  calculus questions stated as expressions are not yet routed to the CAS.
- Formula domains were added in this milestone (draft entries, versions
  bumped); like every Knowledge Layer entry they await two human reviewers.

## Checks run

`npm run check:quick` (guardrails, data validation, seeds, typecheck, lint,
format, unit tests): all PASS at the commit of this report. Integration and
guardrail test results are in the PR.

## Owner decisions requested

1. ADR-029: in-house only, or in-house plus nerdamer-prime 1.5.0 as a
   checked fallback (numbers above).
2. Nothing else new; earlier pending items stand.
