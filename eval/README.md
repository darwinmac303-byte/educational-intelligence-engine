# EIE evaluation harness (`eval/`)

Offline harness for measuring AI models on EIE-Bench items, one exam track at
a time (CBSE, JEE Main, JEE Advanced and NEET are always reported
separately). It is Phase 0.5-A of the Phase 0.5 plan.

**What this is not.** It is not part of the student-facing application. It is
never deployed, it is not imported by the Next.js app, and it does not touch
`src/`, Supabase or Vercel. Python is used here only, under ADR-008, which the
owner accepted for `eval/` only on 2026-12-01.

**Current limits (Phase 0.5-A).** Only the mock and replay providers exist.
Nothing here calls a network service, needs an API key, or spends money: costs
shown are *simulated* from mock prices. The only items are 48 synthetic test
items written for the tests; they are not exam content. Real provider adapters
and real benchmark items come in later milestones, each with its own approval.

## Setup (once)

Needs Python 3.12 and about 300 MB of disk for the packages.

```bash
cd eval
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.lock
```

`requirements.lock` pins every package to an exact version. The direct
dependencies are listed in `pyproject.toml`; all are free and open source.

## Run the example

```bash
cd eval
.venv/bin/python -m eie_eval validate-items fixtures/synthetic-items.yaml
.venv/bin/python -m eie_eval run configs/example-mock-run.yaml
```

`run` sends every synthetic item to the mock provider, scores the answers,
and writes a folder under `eval/runs/` (ignored by git):

| File | What it holds |
|---|---|
| `manifest.json` | Run hash, config, input file hashes, harness/prompt/scoring versions, git commit |
| `results.jsonl` | One line per item: response, tokens, timing, extracted answer, outcome, marks, verifier result, cost |
| `status.json` | `complete`, `interrupted` or `spend_cap_reached`, items done, spend |
| `report.md`, `report.csv` | Per-track tables with `n`, 95 % intervals and small-sample flags |

Running the same command again resumes: finished items are never called
twice. Deleting the run folder and running again gives byte-identical
`results.jsonl`, because the mock is seeded.

## Commands

| Command | What it does |
|---|---|
| `validate-items PATH` | Checks an item file against the schema and lists every problem |
| `run CONFIG [--stop-after N]` | Runs or resumes an evaluation, then writes the report |
| `score CONFIG` | Re-scores a run's saved responses into `rescored.jsonl` (no model calls) |
| `report RUN_DIR` | Rewrites `report.md` and `report.csv` for a run folder |
| `sample-size [--target 0.005] [--errors 0 1 2] [--sides two\|one]` | Verified answers needed to show an error rate is below a target |
| `compare RUN_A RUN_B [--seed N]` | Paired comparison per track: exact McNemar and a bootstrap interval |

Exit codes: `0` success, `2` invalid input (config, items, prices, missing
run), `3` the run stopped at its spend cap.

## Tests and checks

```bash
cd eval
.venv/bin/python -m pytest --cov=eie_eval     # fails below 90 % coverage
.venv/bin/ruff check . && .venv/bin/ruff format --check .
.venv/bin/mypy                                # strict
```

Every test runs with the network blocked (`tests/conftest.py`). The same
four checks run in GitHub Actions (`.github/workflows/eval.yml`) only when
files under `eval/` or `docs/eval/` change.

## Layout

```
eie_eval/
  providers/   base.py (provider interface), mock.py, replay.py, registry
  schema/      item.py (benchmark items), result.py (result lines)
  scoring/     answer extraction, MCQ, numeric/integer, per-track marking
  verifier/    numeric and unit checks, safe symbolic equivalence, MCQ consistency
  stats/       intervals, paired tests, Krippendorff's alpha, sample size
  config.py pricing.py prompting.py runner.py report.py cli.py hashing.py
configs/       example run configuration
fixtures/      synthetic items, synthetic marking schemes, verifier test cases
prices/        mock prices (not real prices; refused for real providers)
tests/         one test file per area, plus end-to-end tests
```

More detail: [`docs/eval/HARNESS.md`](../docs/eval/HARNESS.md) (how it works
and how to add a provider), [`docs/eval/ITEM_SCHEMA.md`](../docs/eval/ITEM_SCHEMA.md)
and [`docs/eval/STATISTICS.md`](../docs/eval/STATISTICS.md).
