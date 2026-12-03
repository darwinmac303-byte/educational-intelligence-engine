# EIE-Bench private item store

Benchmark version: {{BENCHMARK_VERSION}}

Canary: `{{CANARY}}`

The canary is a unique marker for this store. It appears in this README and in
every item file. If it is ever found outside this store (on the web, in a
dataset, in a model's output), the items have leaked.

## Access rules

1. This store is private. Only the owner and the people the owner names may
   read it.
2. Item text, answers, solutions, review forms and the rights register never
   leave this store: not into the EIE repository, chat, issue trackers, shared
   documents or any AI tool, including Claude.
3. The only files shared outside are the reports in `reports/`, which hold
   ids, codes and counts and no item text.
4. Every run that sends items to a model provider is recorded in
   `exposure-log.yaml` (from 0.5-C onwards).
5. Commit before running any command with `--write`; those commands rewrite
   item files and do not keep YAML comments.

## Layout

| Path | Holds |
|---|---|
| `store.yaml` | Store version, benchmark version, canary, created date |
| `items/<track>/` | Item files for the pilot (dev split), one family per file |
| `calibration/` | The calibration items (train split, never scored) |
| `register/rights-register.yaml` | The rights register |
| `register/evidence/` | Agreements and licences the register cites |
| `web-checks/` | Records of the manual web searches, if kept outside the items |
| `reports/` | Check and coverage reports, the only files that are shared |
| `reviews/packets/`, `reviews/keys/`, `reviews/forms/`, `reviews/adjudications/` | Blind review files (0.5-C, and the B-7 dry run) |
| `manifests/` | Freeze manifests, signed by the owner |
| `exposure-log.yaml` | Provider exposure log (0.5-C onwards) |
| `templates/` | Item, review-form and register templates |

## Running the checks

From `eval/` in the EIE repository, with its virtual environment active:

```
python -m eie_eval bench hash     <store> --write   # content hashes for draft and submitted items
python -m eie_eval bench check    <store>           # schema v2, policy, maps, register, duplicates, keys
python -m eie_eval bench coverage <store> --blueprint blueprints/pilot-v1.yaml
python -m eie_eval bench dedupe   <store>           # near-duplicate pairs
```

Each command writes a JSON and a Markdown report into `reports/`. Share those
reports, nothing else.
