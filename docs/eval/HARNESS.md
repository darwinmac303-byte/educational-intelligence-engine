# Evaluation harness: how it works

Status: **Implemented and tested** for Phase 0.5-A, with the mock and replay
providers only. Phase 0.5-B adds schema v2, prompt version 2 and the `bench`
commands (§9); still no provider is called. The design decision is ADR-018 (**Proposed**). Python in
`eval/` is ADR-008, accepted by the owner for `eval/` only on 2026-12-01.
How to install and run: [`eval/README.md`](../../eval/README.md).

## 1. Boundaries

- Offline only. Never deployed, never imported by the Next.js app, no access
  to `src/`, Supabase, Vercel or student data.
- Phase 0.5-A uses no network, no API keys and no money. Every test runs with
  sockets blocked.
- The items in `eval/fixtures/` are synthetic test items. Each stem starts
  with `[SYNTHETIC TEST ITEM, not exam content]`. The marking schemes in
  `eval/fixtures/synthetic-marking.yaml` are also synthetic, not real exam
  schemes. Real patterns and marking schemes come from the official
  documents into the syllabus maps in `eval/syllabus/`
  ([SYLLABUS_MAPS.md](SYLLABUS_MAPS.md)); real items live only in the owner's
  private store, never here.
- CBSE class (Q2) and language (Q3) stay OPEN for the product. Every item
  states both fields, and the schema allows `null` and applies no default.
  For EIE-Bench v1 the owner decided English only and CBSE Classes 11 and 12
  (B1, B2); `bench check` applies those as benchmark policy.

## 2. Flow of one run

```
run config (YAML) ──► prepare ──► for each item not yet done:
                       │            reserve worst-case cost ─► provider.complete()
                       │            ─► settle actual cost ─► score ─► verify
                       │            ─► append one line to results.jsonl
                       └──► manifest.json            status.json, report.md/.csv
```

1. **Config** (`config.py`). Every setting that changes results is written in
   the file: items, marking, prices, seed, provider, generation settings and
   `spend_cap_inr` (required, no default). The config hash is the SHA-256 of
   its canonical JSON, so key order and formatting do not change it.
2. **Prepare** (`runner.prepare`). Loads and validates items, marking and
   prices; applies the track filter; refuses non-synthetic items that are not
   `frozen`; refuses `train` items (calibration items are never scored);
   refuses an empty run. The **run hash** is the SHA-256 of the
   config hash, the SHA-256 of each input file, and the harness, prompt and
   scoring versions. The run folder is `<output_dir>/<run_name>-<hash[:12]>`.
3. **Manifest.** Written once. A later `run` with the same config resumes in
   the same folder only if the new manifest is byte-identical, including the
   git commit and whether the working tree had uncommitted changes. If code
   or inputs changed, it refuses and asks for a new run.
4. **Calls.** Requests are built from the item's visible content only
   (`prompting.py`, prompt version 2: matching items show List I and
   List II, and the answer instructions follow the question type). The prompt
   asks for a final line
   `Answer: ...`. The answer key never enters a request. Only the mock
   provider is handed the key, so it can simulate a chosen accuracy.
5. **Retries.** Timeouts and rate limits are retried up to `max_retries` with
   exponential backoff from `retry_backoff_s`. An item that still fails is
   recorded with outcome `error` and its error kind.
6. **Results.** One canonical JSON line per item, flushed as it is written. A
   line torn by a crash is cut off on resume and the item is run again.

## 3. Providers

`providers/base.py` defines one request and response format for every
model:

- `ModelRequest`: request id (`<item id>#<attempt>`), system prompt,
  messages, `max_output_tokens`, temperature, seed.
- `ModelResponse`: text, `Usage`, `Timing`, stop reason, model name.
- `Usage` is normalised: `input_tokens`, `output_tokens` (**excluding**
  reasoning), `reasoning_tokens`, `cache_read_tokens`, `cache_write_tokens`.
  An adapter whose API folds reasoning into output must split it before
  returning. The tests prove this with a fake folded-reasoning provider that
  runs through the unchanged runner.
- `Timing`: time to first token (if known) and total time, in milliseconds.
- `Capabilities`: whether the model supports reasoning, prompt caching,
  batch and a seed.
- Errors: `ProviderTimeout` and `ProviderRateLimited` are retryable. Any
  `ProviderError` may carry the usage that was billed.

Kinds: `real`, `mock`, `replay`. Built in:

| Provider | Kind | What it does |
|---|---|---|
| `mock` | mock | Seeded by (run seed, model, request id). Options: `accuracy`, `unparseable_rate`, `timeout_rate`, `rate_limit_rate`, `latency_ms`, `latency_jitter_ms`, `ttft_fraction`, `output_tokens` and `reasoning_tokens` ranges. A wrong answer is never the key. |
| `replay` | replay | Returns responses saved in an earlier run's `results.jsonl` (`options.results`). No model is called, nothing is charged. An item with no saved response is an `error` with kind `replay_missing`. |

**Adding a provider** (0.5-C onwards, after approval): write a class that
subclasses `Provider`, set `kind = ProviderKind.REAL`, implement
`complete()`, normalise usage as above, and register it with
`providers.register(name, ProviderKind.REAL, factory)`. The runner, scorers
and reports need no change. The core package imports no provider SDK; a
test fails if any module imports anything outside the standard library and
the approved packages.

## 4. Costs and the spend cap

- **Price file** (`prices/*.yaml`): per (provider, model), USD per million
  tokens for input, output, reasoning (`null` means billed at the output
  rate), cache read and cache write (`null` means unknown, and pricing usage
  that has cache tokens is then an error), the batch multiplier, source URL,
  date, and a status: `mock`, `estimate` or `verified`. The file also holds
  the rupee exchange rate with its own source, date and status.
- Mock prices are refused for real providers, and real prices are refused
  for the mock. Money is computed with `Decimal`, never floats: USD is kept to
  1e-8 and INR to 1e-6.
- **Spend meter.** Before each call the runner reserves the worst case:
  an upper bound on input tokens at the dearest input rate (plain, cache read
  or cache write), plus `max_output_tokens` at the higher of the output and
  reasoning rates, with the batch discount if batch is on. If the reservation would pass
  `spend_cap_inr`, the call is not made and the run stops with
  `spend_cap_reached` (exit code 3). After the call, the actual cost is
  settled. A cap of 0 makes no call at all.
- A failed call with unknown billing is charged at its worst case. A rate
  limit is charged 0.
- Cost labels: `simulated` (mock prices), `real` (estimate or verified
  prices), `none` (replay). Reports always print the label.

## 5. Scoring (`scoring/`, scoring version 1)

| Type | How it is scored |
|---|---|
| `mcq_single`, `assertion_reason` | Exactly one label. Giving several labels is `unparseable`. |
| `mcq_multi` | The exact set is correct. A strict subset with no wrong option is `partial`, and earns marks only if the track's scheme allows it (`per_correct_option`). Any wrong option makes it incorrect. |
| `numeric` | Value within the key's tolerance (`abs_tol` and/or `rel_tol`; there is no default tolerance). Units are converted with Pint. A bare number is read in the key's unit. A unit of another dimension is incorrect; an unreadable unit is unparseable. |
| `integer` | Exact integer. `42.0` counts as 42; `42.5` does not. |
| `matching` | Every pair must match. Naming an item that is not in the question is `unparseable`. |
| `descriptive` | Sent to human grading (`needs_human`). |

Only the last `Answer:` line is read; working above it is never searched.
Outcomes: `correct`, `partial`, `incorrect`, `unattempted` (an explicit
"none"/"skip"), `unparseable` (counted on its own, never as wrong),
`needs_human`, `error`. Marks come from the track's own scheme in the marking
file; a track with no scheme is an error, never another track's scheme.

## 6. Verifier v0 (`verifier/`)

Each check returns `verified`, `mismatch` or `not_checkable`, and never
"probably right".

- **Numeric and units:** converts the answer to the key's unit with Pint
  after a character whitelist, and checks the tolerance. If the key has an
  `exact` form (such as `sqrt(2)`), it also checks symbolic equivalence.
- **Symbolic equivalence:** a small recursive-descent parser builds SymPy
  objects directly. It never calls `eval`, `exec`, `sympify` or
  `parse_expr`, and a test scans the verifier's source code to prove it.
  Only whitelisted functions and constants are read. Limits: 300
  characters, nesting depth 40, exponents up to 64 and numbers up to 30
  digits. Spot checks at seeded random points can only prove a mismatch.
  Only `simplify(candidate − reference) == 0` gives `verified`.
- **MCQ consistency:** when a model gives `Value: ...` with its chosen
  option, checks that the value matches that option and no other.
- **Acceptance test:** 40 known-wrong answers in
  `fixtures/verifier-cases.yaml` give zero false accepts.

## 7. Reports (`report.py`)

- One section per track. There is no pooled row across tracks.
- Within each track: all items, then per subject, difficulty and question
  type.
- Accuracy = correct ÷ scored, where *scored* excludes `needs_human` and
  `error`. Each row shows `n`, scored, every outcome count, a 95 % Wilson
  interval and a 95 % Clopper–Pearson interval.
- Groups with fewer than `small_sample_threshold` scored items (default 30,
  a PROPOSED rule) are flagged.
- Each track also shows verifier counts, token totals, cost with its label,
  and median and p95 latency (marked simulated for the mock).
- The header states whether the items and marking schemes are synthetic,
  whether costs are simulated, and the run status. An unfinished run is
  marked "Run not complete".

## 8. Reproducibility checklist

The same config, seed, input files and harness version give the same run
hash and byte-identical `results.jsonl` and `manifest.json`. The tests run
this twice in separate folders and compare the bytes. A run stopped part way
and resumed matches an uninterrupted run byte for byte, and no item is ever
called twice.

## 9. EIE-Bench tools (`bench/`, Phase 0.5-B)

`python -m eie_eval bench <command>`. Every command that reads a store refuses
a path inside this repository. Reports go to the store's `reports/` (or
`--out`), as Markdown and JSON with ids, codes and counts only, and never
overwrite an earlier report. Exit code 0 means no errors, 1 means the report
has errors, 2 means the command could not run.

| Command | What it does |
|---|---|
| `init-store PATH [--synthetic]` | Creates an empty store with a fresh canary, folders, an empty register, the exposure log, README and templates. Refuses a non-empty folder. |
| `check STORE` | Every author-side check: schema v2, canary, policy (B1 to B11), syllabus, pattern and marking references against the maps, rights against the register, content hashes, key recomputation, duplicates, families and the descriptive cap |
| `hash STORE [--write]` | Writes `content_hash` for draft and submitted items; refuses a changed item that is further along |
| `dedupe STORE [--threshold X]` | Lists exact and near-duplicate pairs |
| `assign-splits STORE [--write]` | Sets each family's split from its folder |
| `coverage STORE --blueprint FILE` | Counts the store against a blueprint ([BLUEPRINT.md](BLUEPRINT.md)) |
| `packet STORE --reviewer ID --items A,B [--role adjudicator]` | Writes a blind packet, key sheet and form ([REVIEW_WORKFLOW.md](REVIEW_WORKFLOW.md)) |
| `compare STORE` | Scores blind answers against the keys and decides each item's next step |
| `freeze STORE [--write]` | Checks the freeze rules; with `--write`, freezes and writes the manifest |
| `draw-chapters SPEC --out FILE [--tracks a,b] [--maps DIR]` | Generates a blueprint from a spec and the maps |
| `validate-map FILE…` | Validates syllabus maps |
| `hash-source FILE…` | Size and SHA-256 of official source documents |

`--policy` and `--maps` override the policy file and the map folder. A
synthetic store uses `eval/fixtures/synthetic-syllabus/`; a real store uses
`eval/syllabus/`.
