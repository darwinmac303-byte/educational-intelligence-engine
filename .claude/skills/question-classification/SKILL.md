---
name: question-classification
description: Classifying questions by track, chapter, topic and difficulty - the engine's lexicon classifier, abstention, the heuristic vs calibrated difficulty scale, held-out evaluation discipline, and how to improve the classifier without overfitting. Use when classifying content, tuning lexicons or difficulty rules, or evaluating classification accuracy.
---

# Chapter and difficulty classification

Code: `src/server/engine/classify.ts` (index per track syllabus, `classify()`
returns ranked topics, abstains when unsure), `lexicon.ts`, `difficulty.ts`.
Evaluation: `scripts/evaluate-engine.ts` → `eval/engine/results/latest.json`,
held-out set `eval/engine/classifier-heldout.yaml`. Latest results and known
weaknesses: `docs/EVALUATION_REPORT.md`.

## Rules

- Classify **per track** against that track's current syllabus version. A
  question can map to several tracks; each mapping and difficulty is separate.
- Prefer abstaining (`abstainedOrAmbiguous`) to a confident wrong answer. A
  confident off-syllabus classification (`offSyllabusConfident`) is the worst
  failure; treat any increase as a regression.
- Engine classifications are suggestions (`classified_by: engine`); a human
  confirms before publication.
- Difficulty: `estimateDifficulty` is a labelled **heuristic** (1–5). It becomes
  calibrated only from real responses via `calibrate` (Rasch). Never present the
  heuristic as calibrated or as matching real exam difficulty.

## Held-out discipline (prevents fake accuracy)

1. Dev fixtures are for tuning; the held-out set is only for measuring.
2. Once you have looked at held-out failures to change the lexicon, that set is
   **seen**: report it as such and create a new held-out set (written before
   any tuning, by someone or something that did not see the lexicon change).
3. Report top-1, top-3, abstention and confident-off-syllabus per track with n.
   Small n → give the count, not just a percentage.

## Improving the classifier

1. Run the baseline: `node scripts/evaluate-engine.ts > reports/before.json`
   (needs the local stack for the syllabus).
2. Change lexicon/rules; add unit tests in `engine.test.ts` for the cases fixed.
3. `node scripts/evaluate-engine.ts > reports/after.json && node scripts/dev/eval-compare.mjs reports/before.json reports/after.json`.
4. Any REGRESSED line must be explained or fixed. Update
   `eval/engine/results/latest.json` and `docs/EVALUATION_REPORT.md` in the PR.

For independent labels, delegate to the `question-classifier` agent (it labels
blind, without seeing the engine output, then compares).
