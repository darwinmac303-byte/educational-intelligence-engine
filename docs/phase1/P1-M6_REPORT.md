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
| Profile `eie-06/2`. Counts read off an EIE-03 solution graph and the Knowledge Layer. No model is used. | `src/server/engine/complexity/profile.ts` |
| Ranking statistics `eie-06-rank/4`: pair resolution with adjudication, Bradley–Terry fit, Spearman, a seeded bootstrap that refits the expert order, and the gate rule (lower 95 % bound ≥ 0.6, plus the design minimums) | `complexity/ranking.ts` |
| Expert-ranking set design: who judges, set size, pairs, scoring, and how to keep the measurement honest | `docs/phase1/EIE-06_RANKING_DESIGN.md` |
| Evaluation script: a descriptive profile of the development sets, or the gate measurement from a ranking file. It refuses blind and held-out sets, and judges who are not appointed. | `scripts/evaluate-complexity.ts` (`npm run eval:complexity`) |
| 19 tests, plus a guardrail that refuses agent commits of judgements | `complexity/complexity.test.ts`, `scripts/guardrails/knowledge-reviews.mjs` |

### The profile

These fields fill the QR's existing `complexity` part.

| Feature | Meaning |
|---|---|
| `steps` | Formula, compute and lookup steps in the graph |
| `formulaCount` | Distinct Knowledge Layer formulas used |
| `distinctConcepts` | Distinct concepts of those formulas, plus any the QR is tagged with |
| `algebraicDepth` | The deepest single step: how deeply its expression nests operators and functions. Add 2 when the formula must be rearranged, and 1 more when the rearranged equation is not linear in the unknown (a quadratic, or the unknown in a denominator, root or function). |
| `unitConversions` | Stated quantities whose unit has another scale or offset than the formula variable's unit, for example mL for a volume in L, km/h, g, kJ/mol or °C. Angles in degrees are not counted, because students use sin 30° as written. Each quantity is matched to a given node by value (in SI) and dimension, one to one. |
| `score` | A provisional composite: steps + 0.5 × concepts + 0.5 × depth + 0.5 × conversions |

The `score` weights are set by hand and frozen before any judgements exist.
They are not fitted. Each profile also lists its reasons, for example "a
formula must be rearranged" or "2 unit conversions (km/h, km/h)".

## Results (development sets, `eval/engine/results/complexity-dev-eie-06-2.json`)

This is a description of agent-written development items, not evidence.

- 72 items solved and profiled; 19 not solved, because the solver abstained.
- **Every profiled item is one step with one formula.**

| Feature | Values (count of items) |
|---|---|
| steps | 1 (72) |
| formulaCount | 1 (72) |
| distinctConcepts | 1 (28), 2 (44) |
| algebraicDepth | 1 (14), 2 (7), 3 (9), 4 (25), 5 (7), 6 (6), 7 (1), 8 (3) |
| unitConversions | 0 (54), 1 (12), 2 (6) |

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
  quantity's SI value and dimension to a given node. Two quantities with
  the same value and dimension could still be confused.
- **No track adjustment.** A conversion counts the same in every track.
  For example, g with g/mol for n = m/M counts as two conversions even
  though the units cancel and students do not convert them. Each track's
  expert order will show whether this hurts.
- **Not used for difficulty.** The profile is not combined with the existing
  difficulty heuristic (`src/server/engine/difficulty.ts`) and does not
  replace it. Neither is a calibrated difficulty.

## Independent review

A separate reviewer agent found that the first version of the gate code
could be met dishonestly. Each of these cases was reproduced:
- a perfect order on 3 to 5 items gave an interval of [1, 1];
- items the engine could not profile were dropped before the expert fit;
- one judge entered twice, or the id `owner`, counted as two independent
  judges;
- an adjudication alone could decide a pair, or overrule two judges who
  agreed;
- the bootstrap did not refit the expert order.

All of these are fixed (`eie-06-rank/2`) and tested.

A second round found more problems:
- the guardrail could be bypassed: judgements could be put outside the
  rankings directory, or written as escaped or explicit YAML keys;
- the bootstrap interval could exclude its own point estimate;
- honest sets at the design minimum failed on a statistical artefact;
- conversions were missed for formula variables in L or mol/L;
- nothing bounded unresolved pairs or judge agreement.

The fixes:
- **Guardrail.** Any agent change under `eval/engine/rankings/` is
  refused, whatever the format. The script reads ranking sets only from
  there, only once committed, and never from a file an agent commit has
  touched.
- **Intervals.** There are now two: one over items, and a conservative one
  over judgements.
- **Gate conditions.** At most 5 % of pairs may be unresolved, and the
  first judges must agree on at least 70 %.
- **Conversions** are now measured against the formula variable's unit,
  and angles are not counted.

A third round found two more gaps, and both are fixed:
- the script read the working copy, so `git update-index --skip-worktree`
  could hide a forged edit. It now reads the content committed at HEAD,
  and refuses symlinks.
- a judge could leave inconvenient pairs without a second judgement.
  Those pairs were dropped as "invalid" and never counted. They now count
  against the 5 % cap.

A fourth pass found that the reviewer list could still be hidden the same
way, and that whole pairs could be left out. Now:
- the reviewer list, the engine and the Knowledge Layer must all match
  HEAD;
- a result records its commit;
- the set must list its planned pairs before judging, and unjudged planned
  pairs count against the cap;
- after a fifth pass, the plan is frozen: the file's first commit must hold
  the items, seed and pairs with no judgements, and they must be unchanged
  at HEAD;
- after a sixth pass, the pairs are no longer a choice: they must equal
  `planPairs(items, pairSeed)` with an owner-chosen seed (ranking
  eie-06-rank/3). The review showed that a plan of the pairs with the
  largest profile-score gaps lifted a failing set (ρ 0.71, gate false) to
  ρ 0.93 and a passing gate, with honest judges;
- after a seventh pass, relabelling item ids can no longer steer the
  seeded plan: items are ordered by a hash of the seed and stem, and the
  stems must be committed before the seed (ranking eie-06-rank/4). The
  review's relabelling search had raised the weaker lower bound by 0.05
  on average and flipped 1 of 12 failing cases to a pass;
- after an eighth pass, the profile is frozen with the plan: the engine,
  the Knowledge Layer and the evaluation script must be unchanged between
  the plan commit and the commit measured, so the profile cannot be tuned
  on committed judgements (reviewers.yaml is excluded, so reviewers can be
  appointed after the plan; the content registry the Knowledge Layer loads
  is included). A final pass found no high-severity issue: with no
  appointed reviewers, `--rankings` cannot produce a passing gate.

The profile is now `eie-06/2`, because its output changed during review:
degrees are no longer counted as a conversion, and mL is. Its tolerance is
now purely relative.

The design minimums, distinct judges and the guardrail are described in
the design document.

The reviewer also confirmed:
- the Bradley–Terry update is a correct MM step, and it converges;
- Spearman with ties is correct;
- the development results reproduce exactly.

## Checks run

- `npm run check:quick`: PASS.
- `npx vitest run src/server/engine/complexity`: 19 tests pass, including the script refusal paths.
- Guardrail tests, including the new rankings rule: pass.

## Owner decisions requested

None new. The gate needs **appointed reviewers** in
`knowledge/reviewers.yaml` to make about 200 pairwise judgements per track,
as described in the design. This is the same reviewer blocker as EIE-05
(`PHASE1_APPROVAL.md` §8).
