# EIE-Bench v1 specification

Status: **Implemented and tested** for the tools and rules below (Phase 0.5-B,
steps B-1 to B-4). **No real item exists yet.** Calibration items, authoring,
review and the pilot run each need the owner's approval first. The structure
is recorded as ADR-019 (Proposed) in `docs/DECISIONS.md`.

## 1. What EIE-Bench is

EIE-Bench is the offline benchmark that decides which models EIE may use
(`docs/AI_ARCHITECTURE.md` §3). It has three sets:

| Set | Holds | v1 target | Status |
|---|---|---|---|
| A, problem solving | A question, its key and a full reference solution | 700 items | Pilot of 160 in 0.5-B and 0.5-C |
| B, tutor dialogues | Multi-turn tutoring exchanges | 100 items | Designed in 0.5-E |
| C, hallucination probes | Questions built to provoke wrong facts | 60 items | Designed in 0.5-E |

The **pilot** is EIE-Bench **v1.0-pilot**: 160 scored set A items, 40 per
track, all in the `dev` split, plus 8 calibration items in `train` that are
never scored. That makes 168 item files in all.

## 2. The owner's decisions (2026-12-01)

These are applied by `bench check` from `eval/policy/eie-bench-v1.yaml`, so they
are never left to memory.

| | Decision | How it is applied |
|---|---|---|
| B1 | English only for EIE-Bench v1 | `language: en` on every real item |
| B2 | CBSE Classes 11 and 12 | `cbse_class` 11 or 12, matching the unit's class in the map; the blueprint draws only those classes |
| B3 | Original questions only; no adapted past-paper, NCERT or coaching-material questions in the pilot | `provenance.origin: original` |
| B4 | A separate private repository under the owner's control holds real items, answers, solutions and rights records | `bench` refuses any store path inside this repository; a test fails if a real item file or a store canary is committed here ([SPLITS_AND_CONTAMINATION.md](SPLITS_AND_CONTAMINATION.md)) |
| B5 | Staged authoring: 8 calibration items first, then measured workload, then approval before the 160 | Process; not started |
| B6 | Set A only | `benchmark_set: A` |
| B7 | Calibration items in `train`, never scored | Folder `calibration/` is `train`; the runner refuses `train` items |
| B8 | Text-only questions | `media` must be empty |
| B9 | Latest official documents; record the exam cycle; check again when new documents appear | Each map records its cycle and source hashes ([SYLLABUS_MAPS.md](SYLLABUS_MAPS.md)) |
| B10 | Synthetic items for the dry run; the owner plays every role | `init-store --synthetic`; synthetic stores accept only synthetic items |
| B11 | CBSE descriptive questions as the official pattern allows, at most 10 of 40 | Blueprint and `bench check` cap at 10 |
| B12 | Two independent blind reviewers and an independent adjudicator, for EIE-Bench only | [REVIEW_WORKFLOW.md](REVIEW_WORKFLOW.md); the app's content pipeline is unchanged |

The **near-duplicate threshold (0.8)** in the policy file is a **proposal**,
not a decision. It is to be tuned on the calibration items.

Q2 (CBSE classes) and Q3 (language) stay OPEN for the **product**. B1 and B2
decide them for EIE-Bench v1 only, which is why the item schema keeps both
fields nullable and the rules live in the benchmark policy.

## 3. An item

One versioned record holding the question, its key, a full reference
solution and everything needed to trust it. Fields and rules:
[ITEM_SCHEMA.md](ITEM_SCHEMA.md). In short:

- **One track.** A question suited to two tracks is written as two items.
- **Classified against the official syllabus**: `syllabus_ref` points at a
  unit, chapter and topics in the track's map, and `pattern_ref` and
  `marking_ref` at the official pattern and marking scheme.
- **Provenance**: original, written by a person, declared so; no AI tool is
  used to write, solve or check it.
- **Rights**: a register entry id. No entry, no item ([RIGHTS_REGISTER.md](RIGHTS_REGISTER.md)).
- **Contamination record**: content hash, nearest duplicate, web check.
- **Family and split**: variants of one idea share a family and a split.

## 4. Versions and statuses

`draft` → `submitted` (the end of authoring) → `in_review` → `adjudication` →
`frozen`, or `rejected` or `retired`. Any change after submission makes a new
`version`; a frozen item never changes, and a later correction creates a new
version and retires the old one. `bench hash` refuses to re-hash a changed item
that is past `submitted`.

## 5. Freeze rules

`bench freeze` freezes an item only if:

1. two reviewers who did not write it both accepted it and both blind answers
   match the key, or, after two reviews, an adjudicator who was neither the
   author nor a reviewer accepted it;
2. its rights are settled (`owned`, `licensed` or `public_domain`);
3. its contamination was checked, and its web check found no close match;
4. no near-duplicate is pending or confirmed.

It then writes a manifest of item ids, versions, content hashes and file
hashes, which the owner signs. Real items are frozen only in 0.5-C, after the
owner approves it.

## 6. Where things live

| What | Where |
|---|---|
| Real items, keys, solutions, review forms, rights register, web-check records, reports | The owner's private store (B4), outside this repository |
| Item, review-form and register templates; the store README | `eval/templates/` |
| Syllabus maps | `eval/syllabus/` ([SYLLABUS_MAPS.md](SYLLABUS_MAPS.md)) |
| Blueprints | `eval/blueprints/` ([BLUEPRINT.md](BLUEPRINT.md)) |
| Benchmark policy | `eval/policy/eie-bench-v1.yaml` |
| Tools | `python -m eie_eval bench …` ([HARNESS.md](HARNESS.md) §9) |

Claude never reads the private store. The owner runs the tools there and
shares only their reports, which hold ids, codes and counts, never item text.
