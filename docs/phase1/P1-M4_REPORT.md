# P1-M4 report: EIE-04 verifier battery and mutation harness

Date: 2026-12-03. Milestone P1-M4 of `docs/PHASE1_APPROVAL.md` §5 (ADR-030).

**Status: Implemented, tested (engineering).** The EIE-04 release gate
(catch ≥ 99 %, false alarms ≤ 2 %, `PHASE1_APPROVAL.md` §2) is **not met**.
On the independent held-out set, 3 of 34 correct solver answers were
refuted (8.8 % false alarms). Every set here was written by agents and no
human has reviewed any of them. The contract now lets a verified answer be
shown as correct (`showableAsCorrect`). No product route calls EIE-04 yet,
and no answer reaches students before the gate and human review.

## What was built

| Part | Where |
|---|---|
| EIE-04's own expression evaluator, sharing no code with the solver's `expr/` | `src/server/engine/verifier/evaluate.ts` |
| Root scan and bisection for formula steps solved for an input, sharing no code with the CAS root finder | `verifier/roots.ts` |
| Verifier `eie-04/1`: six checks and a verdict | `verifier/verify.ts` |
| Mutation harness: 13 kinds of planted error | `verifier/mutate.ts` |
| Evaluation script (blind mode prints aggregates only) | `scripts/evaluate-verifier.ts` (`npm run eval:verifier`) |
| Development corpus: 51 original items, keys computed by script | `eval/engine/verifier-dev-v1.yaml`, generator `docs/research/verifier-p1m4/` |
| Held-out corpus: 70 original items by an agent that saw neither the solver nor the verifier | `eval/engine/verifier-heldout-v1.yaml` (`blind: true`, SHA-256 `5e245024…`) |
| QR contract: new check methods `given_provenance` and `target_match` (neither establishes a value) | `src/server/engine/qr/types.ts` |
| 12 tests | `verifier/verify.test.ts` |

### The checks

1. **recompute_independent**:
   - every node is re-evaluated with EIE-04's own evaluator;
   - constants are re-read from the Knowledge Layer;
   - a formula solved for one of its inputs is re-solved by a root scan, which must find exactly one root in the formula's domain.
2. **back_substitution**: each formula step's values are put into the Knowledge Layer formula itself, not the graph's copy of it. This catches a formula transcribed wrongly in a graph that is otherwise self-consistent.
3. **dimensional_analysis**: every formula variable carries the unit (dimension and scale) the formula requires, and the answer keeps the unit of the node it reports.
4. **validity_conditions**: formula domains hold, and no speed reaches c.
5. **given_provenance**: every given value is a quantity stated in the question (compared in SI), or a zero stated in words that EIE-04 itself recognises ("from rest", "comes to rest"). The check fails if the question's own wording contradicts the binding: EIE-01 gave the value another symbol, or "from X to Y" puts X as the final velocity. A sign the solver inferred from wording (a deceleration) is *inconclusive*: EIE-04 cannot confirm it.
6. **target_match**: EIE-04's own coarse reading of what is asked (time, distance, speed, force, …) must fit the answer node, and no other node may fit it better.

**Verdict.**
- **verified**: checks 1, 2, 3, 5 and 6 all pass, and none fails. This meets the contract rule of two value-establishing methods (recompute and back-substitution).
- **refuted**: any check fails.
- **unverified**: otherwise.

## Results

All results come from runs at `ee7f6e0` (`eie-04/1`, solver `eie-03/4`).

**Development corpus** (solver dev set plus verifier dev set, 72 correct solver graphs). This is tuned against: the binding and target checks were added after the first run showed swapped givens and wrong answer nodes escaping. It is not evidence.
- 72 of 72 correct graphs verified, 0 refuted.
- 805 mutants of verified graphs: every one was not verified, and 752 (93 %) were refuted. The other 53 are sign flips, which stay unverified rather than refuted.

**Held-out corpus**: 70 items, run once and printed as aggregates only (`eval/engine/results/verifier-heldout-v1-ee7f6e0.json`).

| | Count | Rate |
|---|---|---|
| Correct solver graphs | 34 | |
| verified | 29 | 85 % |
| unverified | 2 | |
| **refuted (false alarms)** | **3** | **8.8 %** (gate ≤ 2 %) |
| Wrong solver graphs | 0 | (none to catch) |
| Mutants of verified graphs | 332 | |
| not verified (caught) | 332 | 100 % |
| refuted | 309 | 93 % |

Per error class, every mutant of every kind was caught. 23 of the 56 sign flips were caught only as unverified.

**Reading these numbers.**
- **False alarms.** 3 false alarms in 34 is above the gate. The items are held out and not inspected, so it is not known which check refuted them. The most likely sources are the two wording checks: `target_match`'s coarse reading of the target and the "from … to" rule in `given_provenance`. Finding out needs either a human reviewer looking at those three items, or a new held-out set after a change.
- **Catch rate.** 100 % here means EIE-04 catches *the errors the harness plants*, and the harness was written by the verifier's author. It does not show that EIE-04 catches every real solver error. There were no wrong solver graphs on either set to test that, because the solver abstained instead. What EIE-04 cannot see is a misreading that stays internally consistent and that its own wording checks do not contradict. That class is measured only by the planted `givens_swapped` and `answer_wrong_node` mutants.
- **Solver on the same held-out set** (`eval/engine/results/solver-on-verifier-heldout-v1-ee7f6e0.json`): 34 of 60 answerable agree with the key, **0 wrong**, 26 abstained, and 10 of 10 abstain items correctly abstained. This is the first held-out measurement of `eie-03/4`. It runs on agent-written keys, so it is an engineering indicator, not the ≤ 1 % gate.

The held-out set is now spent. The next change to EIE-04 or EIE-03 needs a new set, preferably with human-reviewed keys.

## Known limits

- **Scope.** EIE-04 checks computation and a few wording contradictions. It does not re-read the question, so whether the solver understood it correctly stays, in the end, with human review.
- **Signs.** Any graph whose given sign was inferred from wording stays unverified, which is a coverage cost.
- **Lookups.** Lookup nodes (atomic data) are not re-checked yet, so a graph with one is never verified.
- **Shared code.** The dimension check uses the shared unit parser `units.ts`. Recompute and back-substitution share no code with the solver.
- **Alternative route.** No alternative-route check yet. That needs a second plan through the formula library and is left for P1-M8 coverage work.
- **Hand-written fixes.** The `target_match` table and the "from … to" rule are hand-written and coarse.

## Checks run

- `npm run check:quick`: PASS.
- `npx vitest run src/server/engine`: PASS.
- Integration, pgTAP and guardrail results are in the PR.

## Owner decisions requested

None new. ADR-029 from P1-M3 and the earlier pending items still stand.
