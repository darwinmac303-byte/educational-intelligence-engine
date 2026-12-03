---
name: benchmark-evaluation
description: Building EIE-Bench items and running evaluations - the offline Python harness in eval/, the engine evaluation script, baseline comparison for regressions, statistics with confidence intervals, and honest evaluation reports. Use when constructing benchmark items or splits, running or extending evaluations, or writing evaluation results.
---

# Benchmark construction and evaluation

Design: `docs/AI_ARCHITECTURE.md` §3 (EIE-Bench v1, metrics, PROPOSED thresholds),
`docs/eval/HARNESS.md`, `docs/eval/ITEM_SCHEMA.md`, `docs/eval/STATISTICS.md`,
ADR-014 and ADR-018. Python 3.12 is accepted for `eval/` only (ADR-008).

## Two evaluators

| What | Command | Needs |
|---|---|---|
| Model/harness (EIE-Bench items, mock or replay providers) | `bash scripts/dev/eval-env.sh` then `cd eval && .venv/bin/python -m eie_eval validate-items <file>` / `... run configs/example-mock-run.yaml` | Python 3.12 |
| Engine (verifier, reference solutions, classifier, weakness simulation, provider guard) | `node scripts/evaluate-engine.ts > reports/engine-eval.json` | local Supabase stack |
| Regression vs committed baseline | `node scripts/dev/eval-compare.mjs eval/engine/results/latest.json reports/engine-eval.json` | – |

`npm run check:full` runs all of them when their prerequisites are present and
reports SKIPPED otherwise.

## Building benchmark items (owner decisions 0.5-B)

- Original items only; English; CBSE Classes 11–12; text-only; Set A first.
- **No AI-generated items in the benchmark** (they share model blind spots).
- Each item: final answer (key, value + tolerance + unit, or marking points; CBSE
  descriptive capped at 10 of 40), reference solution, origin, track-specific
  difficulty, chapter from the current syllabus map.
- Two blind reviewers plus an adjudicator; unresolved items are removed.
- Calibration items live in the train split and are never scored.
- **Real items, answers and rights records stay in the owner's private
  repository.** This repo holds only schemas, code and SYNTHETIC fixtures. Never
  commit, print in a PR, paste into a prompt to an external model, or log a
  real item. The hooks block `eval/**/private/**` and `*.private.*`.

## Running evaluations

- CI and default runs use mock/replay providers only; no network, no cost.
- A live run against a paid model needs the owner's approved budget first; the
  Bash hook asks before any call to a hosted model API.
- Freeze the benchmark version and config per run; keep the run manifest
  (`eval/runs/`, git-ignored) with hashes.

## Reporting (non-negotiable)

- Report n, the count, the point estimate and the 95 % interval (Clopper–Pearson
  for proportions; `eval/eie_eval/stats/`). With small n say "target not yet
  demonstrated", not "passes".
- Separate dev/tuned sets from held-out sets; say when a held-out set has been seen.
- Thresholds in §3.5 are PROPOSED; never describe a result as meeting an
  approved threshold.
- Passing tests is not accuracy. Never claim a model or the engine is accurate
  or production-ready because a suite passed (owner instruction, 2026-12-02).
- Update `docs/EVALUATION_REPORT.md` and `eval/engine/results/latest.json` together;
  explain every REGRESSED line from `eval-compare`.

For an independent run and write-up, delegate to the `benchmark-evaluator` agent.
