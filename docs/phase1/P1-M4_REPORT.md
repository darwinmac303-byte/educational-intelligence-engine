# P1-M4 report: EIE-04 verifier battery and mutation harness

Date: 2026-12-03. Milestone P1-M4 of `docs/PHASE1_APPROVAL.md` §5 (ADR-030).

**Status: Implemented, tested (engineering).** The EIE-04 release gate
(catch ≥ 99 %, false alarms ≤ 2 %, `PHASE1_APPROVAL.md` §2) is **not met**.
On the second independent held-out set, `eie-04/2` refuted 1 of 48 correct
solver answers, a 2.1 % false-alarm rate, just above the gate. Every planted
error was caught. All sets were written by agents and no human has reviewed
them, so even a pass would not be release evidence.
`showableAsCorrect` (P1-M1) honours a verified verdict, but no product route
calls EIE-04 yet, and no answer reaches students before the gate is met and
human review is done.

## What was built

| Part | Where |
|---|---|
| EIE-04's own expression evaluator, sharing no code with the solver's `expr/` | `src/server/engine/verifier/evaluate.ts` |
| Root scan and bisection for formula steps solved for an input, sharing no code with the CAS root finder | `verifier/roots.ts` |
| Verifier `eie-04/3`: six checks and a verdict | `verifier/verify.ts` |
| Mutation harness: 17 kinds of planted error | `verifier/mutate.ts` |
| Evaluation script (blind mode prints aggregates only) | `scripts/evaluate-verifier.ts` (`npm run eval:verifier`) |
| Development corpus: 51 original items, keys computed by script | `eval/engine/verifier-dev-v1.yaml`, generator `docs/research/verifier-p1m4/` |
| Held-out corpora: v1 (70 items) and v2 (80 items), each by an agent that saw neither the solver nor the verifier | `eval/engine/verifier-heldout-v1.yaml` (SHA-256 `5e245024…`), `verifier-heldout-v2.yaml` (`e1399288…`), both `blind: true` and now spent |
| QR contract: new check methods `given_provenance` and `target_match` (neither establishes a value) | `src/server/engine/qr/types.ts` |
| 14 tests | `verifier/verify.test.ts` |

### The checks

1. **recompute_independent**:
   - every node is re-evaluated with EIE-04's own evaluator;
   - constants are re-read from the Knowledge Layer;
   - a formula solved for one of its inputs is re-solved by a root scan, which must find exactly one root in the formula's domain.
2. **back_substitution**: each formula step's values are put into the Knowledge Layer formula itself, not the graph's copy of it. This catches a formula transcribed wrongly in a graph that is otherwise self-consistent.
3. **dimensional_analysis**: every variable of a formula step carries the unit (dimension and scale) the formula requires, and the answer keeps the unit of the node it reports. A formula step must be the variable its formula defines (or, when solved, one of its other variables). Compute and lookup steps are not unit-checked, so a graph containing one is never verified.
4. **validity_conditions**: formula domains hold, and no speed reaches c.
5. **given_provenance**: every given value is a quantity stated in the question with the same dimension (compared in SI), or a zero stated in words that EIE-04 itself recognises ("from rest", "comes to rest", "stops" as a verb, never "a bus stop"). Every stated quantity must be used. A constant must stand for its own symbol exactly (the one alias: g_n as g), so an electron's mass is never "a mass". An angle whose wording says "vertical" or "below" is refuted as θ above the horizontal. When both an initial and a final velocity are stated, each must be marked as such in the wording ("from", "initial", "moving at" / "to", "reaches", "later"), otherwise the graph stays unverified. The check fails if the question's own wording contradicts the binding: EIE-01 gave the value another symbol, or "from X to Y" puts X as the final velocity. A sign the solver inferred from wording (a deceleration) is *inconclusive*: EIE-04 cannot confirm it.
6. **target_match**: EIE-04's own coarse reading of what is asked (time, distance, speed, force, …) must fit the answer node. Another computed step that fits better refutes the graph; a tie, or an answer that only repeats a given, leaves it unverified.

**Verdict.**
- **verified**: checks 1, 2, 3, 5 and 6 all pass, and none fails. This meets the contract rule of two value-establishing methods (recompute and back-substitution).
- **refuted**: any check fails.
- **unverified**: otherwise.

## Results

**1. `eie-04/1` on held-out v1** (70 items, run once at `ee7f6e0`, aggregates only, `eval/engine/results/verifier-heldout-v1-ee7f6e0.json`):
- 29 of 34 correct solver graphs were verified and 2 stayed unverified.
- **3 were refuted, a false-alarm rate of 8.8 %.**
- All 332 mutants were caught.
- The solver `eie-03/4` on the same set: 34/60 correct, 0 wrong.

**2. Independent code review of `eie-04/1`** (changes requested). The reviewer built 7 wrong graphs that `eie-04/1` verified. The planted mutants had missed all of them:
- a compute step or a mis-cited formula step reporting another quantity;
- "3 s" bound as a velocity and "5 m/s" as a time;
- "a bus stop" read as coming to rest;
- an answer that repeats a given;
- g bound as a car's acceleration.

All of these are closed in `eie-04/2`, each with a test, and four mutation kinds were added for them: cross-kind swaps, misbound constants, inserted compute steps and foreign formulas. Blind detection in the evaluation script now matches the solver's script.

**3. `eie-04/2` on held-out v2** (80 new items by a second independent agent, run once at `73baaa6`, aggregates only, `eval/engine/results/verifier-heldout-v2-73baaa6.json`):

| | Count | Rate |
|---|---|---|
| Correct solver graphs | 48 | |
| verified | 44 | 92 % |
| unverified | 3 | |
| **refuted (false alarms)** | **1** | **2.1 %** (gate ≤ 2 %) |
| Wrong solver graphs | 0 | (none to catch) |
| Mutants of verified graphs (17 kinds) | 755 | |
| not verified (caught) | 755 | 100 % |
| refuted | 697 | 92 % |

The solver `eie-03/4` on the same set (`solver-on-verifier-heldout-v2-73baaa6.json`): 48 of 69 answerable agree with the key, **0 wrong**, 21 abstained, 11 of 11 correct abstentions.

**4. Second review of `eie-04/2`** (changes requested). The reviewer found four more ways to get a wrong answer verified:
- **A natural pipeline error.** For "30 degrees with the vertical", the solver used 30° above the horizontal: time of flight 2.04 s instead of 3.53 s. `eie-04/2` verified it. This is the first natural solver error found, and it came from a reviewer, not from either held-out set.
- **Particle constants.** An electron's mass was accepted as a proton's (the constant rule was a prefix match).
- **Velocity order.** Swapped u and v were verified when the stem did not say "from … to".

Fixed in solver `eie-03/5` and verifier `eie-04/3`:
- the solver abstains on angles measured from the vertical or below the horizontal;
- the verifier refutes that reading, needs exact constant symbols, and needs wording that marks which velocity is initial and which is final.

Each fix has a test. **`eie-04/3` and `eie-03/5` have not been measured on a held-out set**, and v1 and v2 are both spent.

**Development corpus** (tuned against, not evidence), on `eie-04/3`: 72 of 72 correct graphs verified, and all 1,217 mutants caught. The solver dev set gives 27 of 30 correct and 0 wrong.

**Reading these numbers.**
- **False alarms.** The rate fell from 8.8 % to 2.1 %, but 1 in 48 is still above the gate. That item is held out and not inspected; a human reviewer would have to look at it.
- **Catch rate.** "100 % caught" covers *the errors the harness plants*, and the harness was written by the verifier's author. Two review rounds found real holes outside it, including one natural solver error that `eie-04/2` verified. Neither held-out set produced a wrong solver graph. The held-out "0 wrong" figures must be read beside that finding, not as evidence that the pipeline makes no errors.
- **What EIE-04 cannot see.** A misreading that stays internally consistent and that its wording checks do not contradict.
- **Status of the sets.** Both held-out sets are spent. The next change needs a new set, preferably with human-reviewed keys.

## Known limits

- **Wording checks.** The binding and target checks are hand-written word rules. Each review round found wording they mishandle, so more almost certainly exists. Until a human-reviewed set says otherwise, a "verified" verdict means only "consistent, and not contradicted by the wording EIE-04 knows".

- **Scope.** EIE-04 checks computation and a few wording contradictions. It does not re-read the question, so whether the solver understood it correctly stays, in the end, with human review.
- **Signs.** Any graph whose given sign was inferred from wording stays unverified, which is a coverage cost.
- **Lookups.** Lookup nodes (atomic data) are not re-checked yet, so a graph with one is never verified.
- **Shared code.** The dimension check uses the shared unit parser `units.ts`, and the graph structure check (`validateGraph`) parses with the solver's expression parser. Recompute and back-substitution share no value logic with the solver.
- **Compute steps.** Any compute step keeps a graph unverified; the current solver emits none.
- **Alternative route.** No alternative-route check yet. That needs a second plan through the formula library and is left for P1-M8 coverage work.
- **Hand-written fixes.** The `target_match` table and the "from … to" rule are hand-written and coarse.

## Checks run

- `npm run check:quick`: PASS.
- `npx vitest run src/server/engine`: PASS.
- Integration, pgTAP and guardrail results are in the PR.

## Owner decisions requested

None new. ADR-029 from P1-M3 and the earlier pending items still stand.
