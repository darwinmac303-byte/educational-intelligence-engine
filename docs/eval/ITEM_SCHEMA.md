# EIE-Bench item schema

Status: **Implemented and tested** (Phase 0.5-A). Source of truth:
`eval/eie_eval/schema/item.py`. Validate a file with
`python -m eie_eval validate-items PATH`, which lists every problem at once.

An item file is YAML with two keys:

```yaml
meta:
  synthetic: true            # true only for test fixtures; every item must agree
  description: "..."
items:
  - { ...item... }
```

Unknown keys are rejected everywhere, so a typo is an error, not a silently
ignored field. Item ids must be unique within a file.

## Item fields

| Field | Type | Rule |
|---|---|---|
| `id` | string | Letters, digits, `.`, `_`, `-`; up to 64 characters |
| `track` | `cbse`, `jee_main`, `jee_advanced`, `neet` | Four separate values. Tracks are never merged. |
| `subject` | string | Required |
| `chapter` | string or null | Optional |
| `difficulty` | `easy`, `medium`, `hard` | Required |
| `question_type` | see below | Decides which answer field is allowed |
| `stem` | string | Synthetic items must start with `[SYNTHETIC`; other items must not |
| `options` | list of `{label, text}` | Labels are single capital letters and unique. Only option types may have options, and they need at least two. |
| `answer` | answer key | Exactly the one field that matches the question type |
| `cbse_class` | integer 1–12 or **null** | **Must be written on every item.** Only CBSE items may set a number. No default: Q2 (CBSE classes in scope) is OPEN. |
| `language` | language tag or **null** | **Must be written on every item**, such as `en` or `hi`. No default: Q3 (benchmark language) is OPEN. |
| `provenance` | see below | Required |
| `rights` | see below | Required |
| `reviews` | list of reviews | Optional until the item is frozen |
| `split` | `dev`, `test` | Required |
| `contamination` | see below | Required |
| `status` | `draft`, `in_review`, `frozen` | Only `frozen` real items can be run |
| `version` | integer ≥ 1 | Default 1 |

## Question types and answer keys

| `question_type` | Answer field | Key rules |
|---|---|---|
| `mcq_single` | `answer.options` | Exactly one label, which must be one of the item's options |
| `assertion_reason` | `answer.options` | Same as `mcq_single` |
| `mcq_multi` | `answer.options` | One or more unique labels from the item's options |
| `numeric` | `answer.numeric` | `value`, optional `unit`, and `abs_tol` and/or `rel_tol` (one is required; no tolerance is assumed). Optional `exact`, an exact form such as `sqrt(2)` that the verifier checks symbolically. |
| `integer` | `answer.integer` | A whole number |
| `matching` | `answer.matching` | A map of left label to right label, with at least two pairs |
| `descriptive` | `answer.reference_text` | A reference answer for human graders; never auto-scored |

## Provenance, rights, reviews, contamination

- `provenance`: `origin` (`original`, `adapted`, `past_paper`, `synthetic`),
  `author_id`, `created_on`, and optional `source`, `source_url` and `notes`.
  `adapted` and `past_paper` items must record `source`. **There is no
  AI-generated origin**: EIE-Bench items are written by people.
- `rights`: `status` (`owned`, `licensed`, `public_domain`,
  `permission_pending`, `unknown`, `not_applicable`), optional `holder` and
  `evidence`. Synthetic items must be `not_applicable`; other items must not
  be.
- `reviews`: each has `reviewer_id`, `decision` (`accept`, `revise`,
  `reject`), `reviewed_on`, and optional `answer_given` and `minutes`. The
  author can never be a reviewer, and each reviewer reviews an item once.
- `contamination`: `label` (`unchecked`, `clean`, `suspected`,
  `contaminated`), optional `checked_on` and `method`.

## Frozen items

An item may be `frozen` only if all of these hold:

1. At least two `accept` reviews from two different reviewers, neither of
   them the author.
2. Rights are settled: `owned`, `licensed` or `public_domain`.
3. Contamination has been checked (the label is not `unchecked`).

The runner refuses to run any non-synthetic item that is not frozen.
Synthetic items are exempt so that the harness can be tested before any real
item exists.

## Result lines

Each line of a run's `results.jsonl` (`eval/eie_eval/schema/result.py`)
records the item's id, track, subject, difficulty and question type; the
provider, model and kind; the number of attempts and the final status
(`ok` or `error`, with the error kind); the full response with its usage and
timing; the parse status, extracted answer, outcome, marks and maximum
marks; the verifier result; the cost record (`real`, `simulated` or `none`,
in USD and INR); and the scoring version.
