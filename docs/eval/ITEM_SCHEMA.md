# EIE-Bench item schema (version 2)

Status: **Implemented and tested** (schema v1 in Phase 0.5-A; v2 in Phase 0.5-B,
PR pending the owner's review). Source of truth: `eval/eie_eval/schema/item.py`.
Validate a file with `python -m eie_eval validate-items PATH`, which lists every
problem at once. Benchmark policy (English only, CBSE Classes 11 and 12, and so
on) is checked separately by `bench check`; see [BENCHMARK_SPEC.md](BENCHMARK_SPEC.md).

Version 2 adds to version 1 and removes nothing. A v1 file (no
`schema_version`) is refused with a message saying so.

An item file is YAML with two keys. In the private store, one file holds one
item family.

```yaml
meta:
  synthetic: false           # true only for test fixtures; every item must agree
  description: "..."         # one line, with no question text
  schema_version: 2
  benchmark_version: EIE-Bench v1.0-pilot
  canary: "EIE-BENCH-CANARY <uuid>"   # the store's canary; bench check requires it
items:
  - { ...item... }
```

Unknown keys are rejected everywhere, so a typo is an error, not a silently
ignored field. Item ids must be unique within a file, and `bench check` also
refuses a repeated id anywhere in the store.

## Item fields

| Field | Type | Rule |
|---|---|---|
| `id` | string | Letters, digits, `.`, `_`, `-`; up to 64 characters. Real items carry track and subject, such as `jm-phy-0001`, and an id is never reused. |
| `family_id` | string | **v2.** Variants of one idea share a family; a family never spans two splits. |
| `version` | integer ≥ 1 | Each change after submission makes a new version. |
| `status` | see [Statuses](#statuses) | |
| `benchmark_set` | `A`, `B`, `C` | **v2.** Set A is problem solving; the pilot is set A only (B6). |
| `split` | `train`, `dev`, `test` | Set by `bench assign-splits`, never by hand. `train` holds calibration items only and is never scored (B7). |
| `track` | `cbse`, `jee_main`, `jee_advanced`, `neet` | Four separate values. Tracks are never merged. |
| `subject` | string | A subject id from the track's syllabus map. |
| `chapter` | string or null | v1 field, kept. Real v2 items leave it null and use `syllabus_ref`. |
| `syllabus_ref` | `{map_id, unit, chapter, topics}` | **v2.** Every id must exist in the official map ([SYLLABUS_MAPS.md](SYLLABUS_MAPS.md)). |
| `pattern_ref`, `marking_ref` | map ids | **v2.** The official question style and marking scheme from the track's map. |
| `cbse_class` | integer 1–12 or null | Must be written on every item. Only CBSE items set a number; the pilot allows 11 and 12 (B2). |
| `language` | language tag or null | Must be written on every item. The pilot allows `en` only (B1). |
| `difficulty` | `easy`, `medium`, `hard` | On the item's own track scale. |
| `question_type` | see below | Decides which answer field is allowed. |
| `skill` | `recall`, `conceptual`, `single_step`, `multi_step`, `multi_concept`, `diagram` | **v2.** No quota in the pilot; the coverage report shows the mix. |
| `expected_solve_minutes` | number > 0 | **v2.** The author's estimate for a prepared student. |
| `stem` | string | Synthetic items must start with `[SYNTHETIC`; other items must not. |
| `options` | list of `{label, text}` | Single capital-letter labels, unique. Only option types have options, at least two. |
| `match_lists` | `{left, right}` | **v2.** Matching items only: the two labelled lists. |
| `answer` | answer key | Exactly the field that matches the question type. |
| `reference_solution` | string | **v2, required.** Every step, in the track's own methods; LaTeX allowed. |
| `media` | list of `{file, alt_text, sha256}` | **v2.** Empty in the pilot (B8, text only). |
| `provenance` | see below | |
| `rights` | see below | |
| `reviews` | list | Filled by `bench freeze` from the review forms. |
| `contamination` | see below | |

## Question types and answer keys

| `question_type` | Answer field | Key rules |
|---|---|---|
| `mcq_single` | `answer.options` | Exactly one label from the item's options |
| `assertion_reason` | `answer.options` | Same as `mcq_single` |
| `mcq_multi` | `answer.options` | One or more unique labels from the item's options |
| `numeric` | `answer.numeric` | `value`, optional `unit`, `abs_tol` and/or `rel_tol` (one is required). `exact`: a machine-checkable exact form, required on real items from submission. `format` (**v2**): the answer format id from the map. |
| `integer` | `answer.integer` | A whole number. `answer.integer_exact` (**v2**): an expression that must equal it exactly, required on real items from submission. |
| `matching` | `answer.matching` | Every left label paired once, with labels from `match_lists`. |
| `descriptive` | `answer.reference_text` and `answer.marking_points` | **v2:** each marking point with its marks, required from submission. Never auto-scored. |

`bench check` recomputes `numeric.exact` and `integer_exact` with the 0.5-A
safe parser and refuses a key that does not match.

## Provenance, rights, reviews, contamination

- `provenance`: `origin` (`original`, `adapted`, `past_paper`, `synthetic`),
  `author_id`, `created_on`, optional `source`, `source_url`, `notes`, and
  **v2** `originality_declaration` (only `true` is accepted) and
  `ai_assistance` (only `"none"` is accepted). There is no AI-generated
  origin. The pilot allows `original` only (B3).
- `rights`: `status` (`owned`, `licensed`, `public_domain`,
  `permission_pending`, `unknown`, `not_applicable`), optional `holder`,
  `evidence`, and **v2** `register_id` (`RR-0001` …), which real items need from
  submission. Synthetic items must be `not_applicable`.
- `reviews`: `reviewer_id`, `decision` (`accept`, `revise`, `reject`),
  `reviewed_on`, and optional `answer_given` (the blind answer), `minutes`,
  and **v2** `role` (`reviewer` or `adjudicator`), `answer_matches_key` (set by
  `bench compare`), `checklist` (the eight questions of
  `CONTENT_PIPELINE.md` §4.3) and `reason_code` (required for revise and
  reject). An accept needs every checklist answer true. The author can never
  review, each person reviews a version once, and there is at most one
  adjudication.
- `contamination`: `label` (`unchecked`, `clean`, `suspected`,
  `contaminated`), optional `checked_on`, `method`, and **v2** `content_hash`
  (written by `bench hash`), `nearest_duplicate` (`item_id`, `similarity`,
  `decision`: `pending`, `distinct`, `variant`, `duplicate`) and `web_check`
  (`checked_by`, `checked_on`, at least two `queries`, `result`: `no_match`,
  `partial_resemblance`, `close_match`).

## Statuses

`draft` → `submitted` → `in_review` → `adjudication` → `frozen`, or `rejected`
or `retired`.

- **Submitted and later** (`submitted`, `in_review`, `adjudication`,
  `frozen`): every author-side field is filled: `syllabus_ref`,
  `pattern_ref`, `marking_ref`, both declarations, `content_hash`, marking
  points for descriptive items. Real items also need `rights.register_id`, a
  `web_check` that is not a close match, and the exact form of numeric and
  integer keys.
- **Frozen** additionally needs:
  1. two `accept` reviews by different reviewers whose blind answers match the
     key, or an accept by an adjudicator who did not review it, after two reviews;
  2. settled rights (`owned`, `licensed` or `public_domain`) for real items;
  3. a contamination check (the label is not `unchecked`);
  4. no `pending` or `duplicate` nearest duplicate.

The runner refuses to run any non-synthetic item that is not frozen, and any
`train` item (calibration items are never scored). Synthetic items are exempt
from the run rule and the rights rule so the tools can be tested and dry-run
before any real item exists.

## Result lines

Each line of a run's `results.jsonl` (`eval/eie_eval/schema/result.py`)
records the item's id, track, subject, difficulty and question type; the
provider, model and kind; the number of attempts and the final status
(`ok` or `error`, with the error kind); the full response with its usage and
timing; the parse status, extracted answer, outcome, marks and maximum
marks; the verifier result; the cost record (`real`, `simulated` or `none`,
in USD and INR); and the scoring version.
