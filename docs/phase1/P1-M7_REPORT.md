# P1-M7 report: EIE-02 integration

Status: **Implemented, tested.** The gate is not met and was not measured.
Blind set v4 needs human reviewers, and none are appointed
(`knowledge/reviewers.yaml` is empty).

## What was built

| Part | Where |
|---|---|
| Classifier `eie-02/4`: the v3 classifier plus evidence from verified solutions, topic tags and prerequisites | `src/server/engine/integrate/classify-solved.ts` |
| Extra-evidence option on the v3 classifier (absent, v3 is unchanged) | `src/server/engine/question-classifier.ts` (`extraEvidence`, `mergeEvidence`) |
| Numerical development set, 82 items with concept labels | `eval/engine/classifier-numeric-dev-v1.yaml` |
| Development benchmark: v2, v3 and v4 on all development data | `scripts/dev/classifier-dev-eval.ts`, `eval/engine/results/classifier-dev-eie-02-4.json` |
| Unit tests (4) | `src/server/engine/integrate/classify-solved.test.ts` |

### 1. Feedback from solutions

EIE-01 reads the question, and EIE-03 tries to solve it. If EIE-04 then
verifies the solution, each top-level concept of the Knowledge Layer
formulas it used adds evidence to the classifier. The evidence carries the
text "solution uses <formula id>", so a reviewer can see why it was added.

- Each concept's weight is 1.0, the same as one specific two-word phrase.
- The weight was set by hand before any measurement and was not tuned.
- An unsolved, abstained or unverified solution adds nothing. In that case
  the result is identical to v3; a test checks this.

### 2. Topic tags

The Knowledge Layer has sub-concepts that are finer than a chapter, such as
`phy.projectile.range` or `che.mole.molar_mass`. A sub-concept becomes a tag
when either:
- the verified solution used it; or
- one of its terms appears in the stem.

A tag is given only under a parent concept that the **chosen chapter of
this track** teaches, according to that track's concept cards. So a tag
never crosses tracks or chapters. If the classifier is not confident, no
tags are given.

### 3. Concept graph

For a confident placement, the result lists prerequisites from the
`prerequisite` edges in `knowledge/concept-graph.yaml`. It starts only from
concepts and sub-concepts that the chosen chapter teaches. It keeps only
prerequisites that this track teaches somewhere, so a NEET result never
lists a mathematics concept. Concepts the question already shows are left
out. Weakness detection can use this list
later. The edges are drafts by the agent and have not been reviewed by a
person.

## Benchmark of the non-embedding improvements (development data only)

`node scripts/dev/classifier-dev-eval.ts` was run against the local Supabase
syllabus on 2026-12-04. Every set below is development data: the seed
fixtures and the M7 held-out set were used to tune v3. The numerical set's
stems and labels were written by the same agent that wrote the classifier.
**None of this is evidence for the release gate.**

The numerical set labels each item with a concept, not a chapter. Scoring
maps that concept to the chapters that teach it in the item's track, using
the concept cards, which are drafts. This is close to circular. The
solution's formulas name the same concepts the labels use. So the numerical
set shows that the feedback path works. It does not show how much it would
help on unseen questions.

Chapter top-1, then precision when confident, then coverage (confident
answers out of all items):

| Set, track | n | v3 | v4 (eie-02/4) |
|---|---|---|---|
| Fixtures, CBSE | 36 | 32 · 29/30 · 30 | same |
| Fixtures, JEE Main | 30 | 28 · 25/26 · 26 | same |
| Fixtures, NEET | 27 | 24 · 21/22 · 22 | same |
| M7 held-out (dev), CBSE | 46 | 42 · 41/42 · 42 | same |
| M7 held-out (dev), JEE Main | 37 | 33 · 32/34 · 34 | same |
| M7 held-out (dev), NEET | 36 | 33 · 31/32 · 32 | same |
| Numerical dev, CBSE | 30 | 26 · 23/26 · 26 | **30 · 29/29 · 29** |
| Numerical dev, JEE Main | 27 | 25 · 19/20 · 20 | **26 · 24/25 · 25** |
| Numerical dev, NEET | 25 | 22 · 20/20 · 20 | **25 · 24/24 · 24** |

Off-syllabus items placed with confidence: 0 for both v3 and v4. There were
28 such items, all in the M7 held-out set.

- **The fixtures and the M7 set are unchanged** because the solver solves
  almost none of them. Those questions are conceptual, or they use formulas
  the pilot Knowledge Layer (16 formulas) does not have.
- **On the numerical set, the gains come from questions solved with
  verification** (63 of 82). Most of these, such as "a stone is dropped…" or
  "find the retardation", give the text classifier only weak evidence.
- One confident v4 error: "A body of mass 4 kg moving at 6 m/s. Find the
  force on it." is classified as mathematics in JEE Main. The question is
  ill-posed: its solver key is "should abstain". v3 gets it wrong too.
- Topic tags were given on 42 of 82 numerical items, and prerequisites on
  36 (after the review fix, which also counts sub-concept edges). The tags are the sub-concepts the Knowledge Layer has: equations of
  motion (20), projectile range, time of flight and maximum height (9),
  molar mass (6), molarity (4), and quadratic roots (3). How useful the tags
  are has not been measured.

Topic tags can also match on stem terms alone. For example, "thrown
vertically upward … maximum height" is tagged `phy.projectile.max_height` in
JEE Main and NEET, where one chapter teaches both kinematics and projectiles.
In CBSE, kinematics is its own chapter, so the same question gets no tag.
Tags are suggestions, like the placement.

The engine is not yet called by the platform pipeline.

## Blind set v4: blocked on reviewers

The gate needs a blind set that has been reviewed by people (PHASE1_APPROVAL
§2): two independent reviewers plus an adjudicator. Neither the classifier's
author nor any agent can certify it. Until reviewers are appointed:

- no v4 blind set exists, and `CLASSIFIER_RELEASE_GATE.met` stays `false`;
- the classifier remains a suggestion system. A person confirms each
  placement.

The design for v4 follows the blind-set rules of v2 and v3, with two
additions for the solution path:
- a quota of numerical items that the solver can and cannot solve,
  including items the solver may solve and verify wrongly (for example a
  misread stem), so a false accept that pushes a wrong placement is counted;
- items whose formula sits in a chapter that teaches it in one track but
  not in another.

Once reviewers exist, the steps are:
1. An agent with no access to the classifier code drafts candidate stems,
   or reviewers write them.
2. Two reviewers label each stem blind, and an adjudicator resolves
   disagreements.
3. The set's SHA-256 is committed, and the set is run once on a frozen
   `eie-02/4`.

## Embeddings (ADR-028)

**Not proposed.** On development data, the misses that remain are mostly
conceptual questions with weak wording and ill-posed numericals. There is
no measurement showing that embeddings would fix them. Running local
embeddings over EIE content would also need G-2, which is still pending.
ADR-028 stays deferred.

## Review

An independent review found that prerequisites were not filtered by track
or by the classification status. For example, a NEET question could list a
mathematics prerequisite. This is fixed, and a test covers it. The review
could not make an unverified or wrong solution push a confident placement.

## Checks

- `npx vitest run src/server/engine/integrate src/server/engine/question-classifier`: 17/17 pass.
- `npm run check:quick`: passes (2026-12-04).
- The development benchmark above was run against the local Supabase stack
  (`npx supabase db reset`).
