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

- **Judges.** Two independent reviewers judge each pair, and a third person
  adjudicates the pairs on which they disagree. All three must be people
  the owner has appointed in `knowledge/reviewers.yaml`.
- **Agents never judge.** Agent judgements are refused by the schema (judge
  ids must be `reviewer:<id>` or `owner`), and also by the evaluation
  script (every id must be appointed). An agent may prepare the pair list.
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

1. **Resolve each pair** (`resolvePairs`). If the two judges agree, their
   answer stands. If they disagree, the adjudicator's answer is used.
   Pairs left unresolved are reported and dropped.
2. **Fit an expert order.** A Bradley–Terry model (`bradleyTerry`, MM
   algorithm) is fitted with a weak prior, so items that win or lose every
   comparison stay finite. Ties count as half a win.
3. **Compare.** Spearman's ρ is computed between the Bradley–Terry
   strengths and the profile `score`. Ties get average ranks.
4. **Uncertainty.** A 95 % percentile bootstrap over items (1000
   resamples, fixed seed) gives an interval.
5. **Gate.** The gate is met **only if the lower bound of the 95 %
   interval is ≥ 0.6**. A point estimate of 0.6 on a small set is not
   enough.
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
