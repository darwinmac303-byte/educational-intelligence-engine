# EIE-Bench splits and contamination controls

Status: **Implemented and tested** for the pilot rules below. The seeded
hold-out for a `test` split is **not built**: the test split is written in
0.5-E, after the pilot.

## 1. Splits

| Split | What goes in it | How it may be used |
|---|---|---|
| `train` | Only the 8 calibration items (B7) | Worked examples when prompt formats are designed. **Never scored**: the runner refuses any `train` item. |
| `dev` | All 160 pilot items | Scored in the 0.5-C pilot. Treated as exposed once any provider has seen them. |
| `test` | Nothing yet | Written fresh in 0.5-E; final model decisions only, with a limited number of runs, stored apart from dev items. |

The pilot cannot double as the held-out test: sending items to a provider's
API exposes them.

**Assignment.** `bench assign-splits <store> [--write]` sets every item's
split from its store folder: `calibration/` is `train`, `items/` is `dev`
(the folder rules are in `eval/policy/eie-bench-v1.yaml`). A whole family is
assigned at once, and a family found in two folders is refused, so variants
of one idea never straddle two splits. In the pilot no random draw is needed;
the seeded draw for `test` comes with 0.5-E. `bench check` refuses any item
whose split differs from its folder's.

## 2. Contamination controls

| Control | How it works | Tool or rule |
|---|---|---|
| Original writing | Written from scratch with no AI help, nothing copied or paraphrased; declared on every item | Schema: `originality_declaration: true`, `ai_assistance: none`; policy: `origin: original` |
| Exact duplicates | SHA-256 of the normalised question (Unicode-normalised, lower case, spacing and LaTeX markup removed; stem, options and matching lists) compared with every other item | `bench hash`, `bench check`, `bench dedupe` |
| Near duplicates | Jaccard similarity of character 5-grams of the normalised text (Python standard library only; no embedding model) against every item in the store. Pairs at or above the threshold go to the author to mark `distinct`, `variant` (same family) or `duplicate`. | `bench dedupe`, `bench check`; threshold 0.8 is a **proposal** to be tuned on the calibration items |
| Web check | At least two manual searches per item for its distinctive wording and numbers, recorded with who, when and the result: `no_match`, `partial_resemblance` (kept, flagged) or `close_match` (rewritten or dropped). No search API. | Schema requires the record from submission and refuses a close match |
| Private store | Real items live only in the owner's private store, never in this repository, chat, issue trackers or shared documents | `bench` refuses a store path inside this repository; `eval/tests/test_repo_guard.py` fails if any non-synthetic item file, store config or store canary is committed |
| No AI exposure outside logged runs | Item text is never pasted into any AI tool, Claude included. The owner runs the tools and shares only reports | Reports hold ids, codes and counts; error messages never quote item text |
| Canary | A random `EIE-BENCH-CANARY <uuid>` per store, in its README, its templates and every item file, so a leaked copy can be recognised | `bench init-store` creates it; `bench check` requires it in every item file |
| Exposure log | Every run that sends items to a provider records which items, provider, model and date | `exposure-log.yaml` in the store, from 0.5-C; the 0.5-A run manifest already records runs |
| Split integrity | A family spanning two splits, or a split that differs from the folder, is refused | `bench assign-splits`, `bench check` |
| App separation | Benchmark items never enter the app's question bank, retrieval index, prompt examples (except `train`) or any training data | Process rule; the items never reach this repository |
| Reports | Published results never include item text; any example shown comes from `train` | Process rule |
| Refresh | Proposed: replace about 20% of the test split each year, and retire any item found online | From 0.5-E |

These controls lower the risk; none removes it. A model may still have seen a
public problem that resembles an original item, which is why the web check
records partial resemblance and the 0.5-C report will show scores with and
without the flagged items.
