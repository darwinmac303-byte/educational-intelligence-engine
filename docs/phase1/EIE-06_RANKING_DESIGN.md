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
  - ranking sets live only in `eval/engine/rankings/`. The PR guardrail
    refuses any agent commit that changes anything in that directory,
    whatever the format, and the merge script never self-merges such a PR;
  - the evaluation script reads ranking sets only from that directory, and
    only the content committed at HEAD, never the working copy. It refuses
    a file with uncommitted changes, a symlink, and a file that any commit
    with an agent trailer has touched.
  - the reviewer list is read from HEAD too. The script refuses to measure
    while the engine, scripts or Knowledge Layer have uncommitted changes,
    or while any file is flagged skip-worktree or assume-unchanged. The
    output records the commit and the Knowledge Layer version, so the
    profile weights a result used can always be traced.

  The trailer check, like the guardrail, relies on the commit convention.
  It is not a security boundary (CLAUDE.md §10). The owner's review of the
  PR that adds a ranking set is what makes the set trustworthy.

  An agent may prepare an item list outside that directory. The owner or a
  reviewer then commits the set.
- **One judgement per judge per pair.** A file where one judge judges the
  same pair twice is refused. So is a set that has the same stem under two
  ids.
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
- **Planned pairs.** The pairs are not chosen by anyone. They must be
  exactly `planPairs(items, pairSeed)` (`ranking.ts`). The items are
  ordered by a hash of the seed and each normalised stem, never by id, so
  relabelling ids cannot steer the plan. Each of 4 rounds then shuffles
  that order with the seed and pairs each item with the next in a cycle,
  so each item is in about 8 pairs and a set has about 4n pairs. The
  script refuses any other pair list, so pairs cannot be picked, for
  example by profile-score gaps. The plan is frozen in **two commits**:
  1. the set file's first commit holds the items only (no `pairSeed`,
     `pairs` or judgements);
  2. a later commit adds `pairSeed`, **chosen by the owner** after the
     items are committed, and the `pairs`, with `judgements: []`.

  The script refuses a set whose items change after commit 1, whose seed
  or pairs change after commit 2, or that has judgements before or in
  commit 2. So stem wording cannot be tuned against a known seed, a planner
  cannot try seeds until a draw looks favourable, and neither pairs nor
  items can be chosen or dropped once judging has started. The choice of
  items is the one remaining freedom; only the owner's review of commit 1
  covers it.
- **Pairs.** Each item appears in about 8 pairs, so about 4n pairs per set
  (about 200 for 50 items), drawn by `planPairs` from the owner's seed. Each pair is judged by both reviewers. The order of the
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
4. **Uncertainty.** Two 95 % percentile bootstraps, each with 1000
   resamples, a fixed seed and interpolated quantiles:
   - **Over items:** resample the items, keeping the expert order fitted
     on all the data. This covers which items were drawn.
   - **Over judgements:** resample the resolved pairs, refit Bradley–Terry
     and recompute ρ. This covers judgement noise. Refitting on fewer
     distinct pairs makes the strengths noisier, so this interval is
     usually wider and lower than the one over items, though not always.
     The gate takes both.
5. **Gate.** The gate is met **only when all of these hold**:
   - both lower 95 % bounds, over items and over judgements, are ≥ 0.6;
   - at least 40 items are both compared and profiled;
   - there are at least 3 resolved pairs per compared item;
   - at least 90 % of the set's items are profiled;
   - at least 90 % of the bootstrap resamples are usable;
   - at most 5 % of the **planned** pairs are unresolved, unjudged or
     lack two distinct first judges. Skipping or leaving out inconvenient
     pairs can therefore shift the result only within that 5 %;
   - the first judges agree on at least 70 % of judged pairs.

   The result lists every condition that failed. A point estimate of 0.6,
   or a perfect order on a handful of items, is not enough.
6. **Agreement.** If the first judges agree on fewer than 70 % of pairs,
   the task itself is unclear and the gate is not met. The fix is to
   refine the question to judges, not the profile.

On synthetic judges who follow a strong true order, sets at the minimum
size pass. For example, 40 items with 3 pairs per item gave ρ = 0.90, an
interval over items of [0.80, 0.95] and an interval over judgements of
[0.75, 0.90]. These are tests of the statistics only.

`npm run eval:complexity -- --rankings <set.yaml>` runs these steps.

## Keeping the measurement honest

- The profile weights in `src/server/engine/complexity/profile.ts` are
  hand-set and frozen **before** any judgements are read. The script
  enforces this: the engine (`src/server/engine`), the Knowledge Layer
  (`knowledge/` except `reviewers.yaml`, `src/server/knowledge`, and the
  content registry it loads: `src/server/content`, `content/registry`) and
  the evaluation script must be
  unchanged between the plan commit (the one that adds `pairSeed`) and the
  commit measured. A set is measured on a checkout whose code matches the
  plan commit; after the engine has moved on, the set is spent for it. If the weights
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
pairSeed: 20261204
pairs: # exactly planPairs(items, pairSeed); shortened here
  - [c01, c07]
  - [c03, c09]
judgements:
  - { a: c01, b: c07, harder: b, judge: "reviewer:r1" }
  - { a: c01, b: c07, harder: b, judge: "reviewer:r2" }
  - { a: c03, b: c09, harder: tie, judge: "reviewer:r3", adjudication: true }
```

Schema: `rankingSetSchema` in `src/server/engine/complexity/ranking.ts`.
