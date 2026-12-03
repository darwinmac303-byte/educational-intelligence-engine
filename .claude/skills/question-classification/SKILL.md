---
name: question-classification
description: Classifying questions by track, chapter, topic and difficulty - the engine's concept-card classifier (v3), abstention, the heuristic vs calibrated difficulty scale, held-out evaluation discipline, and how to improve the classifier without overfitting. Use when classifying content, editing concept cards or difficulty rules, or evaluating classification accuracy.
---

# Chapter and difficulty classification

Code: `src/server/engine/question-classifier.ts` (`classifyQuestion(index,
track, text)`: subject over all four subjects, then chapter from concept
cards + BM25, then not-taught-in-track abstention, then confidence),
`concepts/library.ts` (EIE-authored concepts: terms, notation),
`concepts/cards.ts` (per track: chapter → concepts; absent = not taught),
`concepts/features.ts` (term, notation and quantity/unit evidence),
`classify.ts` (lexical BM25, no query expansion), `difficulty.ts`.
Development loop: `node scripts/dev/classifier-dev-eval.ts [--errors]`
(fixtures + M7 held-out only). Blind sets `eval/engine/classifier-v2.yaml`
and `classifier-v3.yaml` are read only by `EIE_BLIND_EVAL=1 node
scripts/evaluate-engine.ts`, once per frozen version. Latest results and known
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
2. Once you have looked at held-out failures to change cards or rules, that set
   is **seen**: report it as such and create a new held-out set (written before
   any tuning, by someone or something that did not see the change).
   Never open a blind set file or the per-item errors of a blind run.
3. Report top-1, top-3, abstention and confident-off-syllabus per track with n.
   Small n → give the count, not just a percentage.

## Improving the classifier

1. Run the baseline: `node scripts/dev/classifier-dev-eval.ts > reports/before.json`
   (needs the local stack for the syllabus).
2. Change concept terms or cards as general subject knowledge (never a patch
   for one item); add unit tests in `question-classifier.test.ts`.
3. Re-run the dev eval and compare. When the version is frozen and
   committed, run the blind evaluation once and report it as is.
4. Any REGRESSED line must be explained or fixed. Update
   `eval/engine/results/latest.json` and `docs/EVALUATION_REPORT.md` in the PR.

For independent labels, delegate to the `question-classifier` agent (it labels
blind, without seeing the engine output, then compares).
