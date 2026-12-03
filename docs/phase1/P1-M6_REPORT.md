# P1-M6 report: EIE-06 complexity profile

Date: 2026-12-03. Milestone P1-M6 of `docs/PHASE1_APPROVAL.md` §5.

**Status: Implemented, tested (engineering).** The profile is computed. The
EIE-06 gate is **Spearman ≥ 0.6 with an expert order**. It is **not
measured**, because no expert order exists: there are no appointed
reviewers. Until the gate is met, the profile must not be used for
difficulty labels or adaptive selection.

## What was built

| Part | Where |
|---|---|
| Profile `eie-06/1`. Counts read off an EIE-03 solution graph and the Knowledge Layer. No model is used. | `src/server/engine/complexity/profile.ts` |
| Ranking statistics `eie-06-rank/1`: pair resolution with adjudication, Bradley–Terry fit, Spearman, a seeded bootstrap, and the gate rule (lower 95 % bound ≥ 0.6) | `complexity/ranking.ts` |
| Expert-ranking set design: who judges, set size, pairs, scoring, and how to keep the measurement honest | `docs/phase1/EIE-06_RANKING_DESIGN.md` |
| Evaluation script: a descriptive profile of the development sets, or the gate measurement from a ranking file. It refuses blind and held-out sets, and judges who are not appointed. | `scripts/evaluate-complexity.ts` (`npm run eval:complexity`) |
| 10 tests | `complexity/complexity.test.ts` |

### The profile

These fields fill the QR's existing `complexity` part.

| Feature | Meaning |
|---|---|
| `steps` | Formula, compute and lookup steps in the graph |
| `formulaCount` | Distinct Knowledge Layer formulas used |
| `distinctConcepts` | Distinct concepts of those formulas, plus any the QR is tagged with |
| `algebraicDepth` | The deepest single step: how deeply its expression nests operators and functions. Add 2 when the formula must be rearranged, and 1 more when that means solving a polynomial of degree 2 or higher. |
| `unitConversions` | Stated quantities the solution uses that need a scale or offset change to reach SI (for example g, km/h, degrees, kJ/mol) |
| `score` | A provisional composite: steps + 0.5 × concepts + 0.5 × depth + 0.5 × conversions |

The `score` weights are set by hand and frozen before any judgements exist.
They are not fitted. Each profile also lists its reasons, for example "a
formula must be rearranged" or "2 unit conversions (km/h, km/h)".

## Results (development sets, `eval/engine/results/complexity-dev-eie-06-1.json`)

This is a description of agent-written development items, not evidence.

- 72 items solved and profiled; 19 not solved, because the solver abstained.
- **Every profiled item is one step with one formula.**

| Feature | Values (count of items) |
|---|---|
| steps | 1 (72) |
| formulaCount | 1 (72) |
| distinctConcepts | 1 (28), 2 (44) |
| algebraicDepth | 1 (14), 2 (7), 3 (9), 4 (25), 5 (7), 6 (6), 7 (1), 8 (3) |
| unitConversions | 0 (46), 1 (20), 2 (6) |

**Reading this.** The solver currently solves only single-formula
questions. On today's items, almost all the spread in `score` comes from:
- `algebraicDepth`, which is how a formula's expression is written as much
  as how hard it is to use;
- unit conversions.

So on these items the profile mostly ranks formulas, not reasoning. It has
two parts that do not vary yet, `steps` and `formulaCount`. Those parts will
only start to vary once the solver chains formulas.

This is the main risk for the gate. The expert-ranking set must include
multi-step questions. They can only be ranked fairly once the solver solves
them.

## Known limits

- **Nesting is a proxy.** `algebraicDepth` counts how deeply an expression
  nests operators and functions. A long but routine formula can score above
  a short one that needs insight. Whether that matches how experts rank
  them is exactly what the gate measures.
- **Unsolved questions.** A question the solver does not solve gets no
  profile, so no complexity is reported for it.
- **Conversions.** A unit conversion is detected by matching a stated
  quantity's SI value to a given node. Two quantities with the same SI
  value could be confused, although this has not been seen on the
  development sets.
- **Not used for difficulty.** The profile is not combined with the existing
  difficulty heuristic (`src/server/engine/difficulty.ts`) and does not
  replace it. Neither is a calibrated difficulty.

## Checks run

- `npm run check:quick`: PASS.
- `npx vitest run src/server/engine/complexity`: 10 tests pass.

## Owner decisions requested

None new. The gate needs **appointed reviewers** in
`knowledge/reviewers.yaml` to make about 200 pairwise judgements per track,
as described in the design. This is the same reviewer blocker as EIE-05
(`PHASE1_APPROVAL.md` §8).
