# EIE-06 expert-ranking set: design

Status: **Planned.** Nothing has been collected yet, because no reviewers are
appointed (`knowledge/reviewers.yaml` is empty). This document fixes how the
set will be built and scored, so that the measurement cannot be tuned after
the fact.

## What the gate measures

The EIE-06 gate (`docs/PHASE1_APPROVAL.md` §2) is **Spearman ≥ 0.6 between
the complexity profile and an expert order**. The profile is not used for
difficulty labels or adaptive selection until the gate is met.

"Complexity" here means **how much work a question takes**: the steps, the
formulas, the rearranging and the conversions. It does not mean how many
students get it wrong. Difficulty from student responses is a separate,
calibrated measure (Rasch, `docs/AI_ARCHITECTURE.md` §8.3).

## Who judges

- **Judges.** Two independent reviewers judge each pair, and a third
  person adjudicates the pairs on which they disagree. All three must be
  people the owner has appointed in `knowledge/reviewers.yaml` as
  `reviewer:<id>`. The bare id `owner` is not accepted here: an owner who
  wants to judge appoints themself under a reviewer id, so each judge is
  one distinct, recorded person.
- **Agents never judge.** Three checks keep agent judgements out:
  - the schema accepts only `reviewer:<id>` judges;
  - the evaluation script refuses any id that is not appointed;
  - the PR guardrail refuses agent commits that add judgements under
    `eval/engine/rankings/`, and the merge script never self-merges such
    a PR.

  An agent may prepare the item list, but never the judgements.
- **One judgement per judge per pair.** A file where one judge judges the
  same pair twice is refused.
- **Judges work blind.** They see only the two question stems, with no
  profile, score or solution.
- The reviewers are volunteers at ₹0. Reaching them is the owner's step,
  not Claude's.

## The set

- **One set per track.** CBSE, JEE Main, JEE Advanced and NEET are never
  ranked together. A JEE Advanced item is not "harder" than a CBSE one on a
  shared scale. A set file names exactly one track.
- **Size.** 40 to 60 items per track that the engine solves, spread across
  subjects and chapters. They must include items with more than one step,
  because today's development items are all single-step (see the P1-M6
  report).
- **Items.** Original or owner-approved items only, under the content
  decisions CA-1 to CA-5. No copyrighted commercial preparation books.
- **Pairs.** Each item appears in about 8 pairs, so about 4n pairs per set
  (about 200 for 50 items). The pairs are drawn at random with a fixed,
  recorded seed. Each pair is judged by both reviewers. The order of the
  pairs and of the two items in a pair is shuffled for each reviewer.
- **Question to judges:** "For a student preparing for <track>, which of
  these two questions takes more work to solve: more steps, more
  rearranging, more conversions? Answer A, B, or about the same."

## Scoring

1. **Resolve each pair** (`resolvePairs`).
   - A pair counts only if at least two distinct first judges judged it.
   - If they agree, their answer stands, and any adjudication of that pair
     is ignored.
   - If they disagree, exactly one adjudication decides, and it must come
     from someone who is not one of the first judges.
   - Pairs that are unresolved or invalid are reported and dropped.
2. **Fit an expert order.** A Bradley–Terry model (`bradleyTerry`, MM
   algorithm) is fitted on **all** of the set's items with a weak prior,
   so items that win or lose every comparison stay finite. Ties count as
   half a win. Items are dropped only after this fit, which means the
   engine's coverage cannot change the expert order.
3. **Compare.** Spearman's ρ is computed between the Bradley–Terry
   strengths and the profile `score`. Ties get average ranks.
4. **Uncertainty.** A 95 % percentile bootstrap over items gives an
   interval: 1000 resamples with a fixed seed, and interpolated quantiles.
   Each resample refits Bradley–Terry on the comparisons among the
   resampled items, so the interval covers judgement noise as well as
   which items were drawn.
5. **Gate.** The gate is met **only when all of these hold**:
   - the lower bound of the 95 % interval is ≥ 0.6;
   - at least 40 items are both compared and profiled;
   - there are at least 3 resolved pairs per compared item;
   - at least 90 % of the set's items are profiled;
   - at least 90 % of the bootstrap resamples are usable.

   The result lists every condition that failed. A point estimate of 0.6,
   or a perfect order on a handful of items, is not enough.
6. **Agreement is reported too:** how often the two first judges agreed. If
   they agree on fewer than about 70 % of pairs, the task itself is
   unclear. The fix is to refine the question to judges, not the profile.

`npm run eval:complexity -- --rankings <set.yaml>` runs these steps.

## Keeping the measurement honest

- The profile weights in `src/server/engine/complexity/profile.ts` are
  hand-set and frozen **before** any judgements are read. If the weights
  are later fitted to judgements, each track's set is split 50/50 with a
  recorded seed. Weights are fitted on one half, and the gate is measured
  only on the other half.
- A set that has been used for the gate is spent, in the same way as the
  held-out sets.
- Judgement files hold reviewer ids, never names or contact details.

## File format

```yaml
set: eie06-cbse-v1
track: CBSE
items:
  - { id: c01, stem: "..." }
judgements:
  - { a: c01, b: c07, harder: b, judge: "reviewer:r1" }
  - { a: c01, b: c07, harder: b, judge: "reviewer:r2" }
  - { a: c03, b: c09, harder: tie, judge: "reviewer:r3", adjudication: true }
```

Schema: `rankingSetSchema` in `src/server/engine/complexity/ranking.ts`.
