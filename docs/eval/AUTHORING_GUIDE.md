# EIE-Bench authoring guide

Status: **Ready for the calibration items.** No item has been written. The
difficulty descriptions in §3 are a **proposal** to be corrected after the 8
calibration items, as the plan requires, and the near-duplicate threshold is a
proposal to be tuned on them.

This guide is for whoever writes EIE-Bench items. It applies to set A in the
pilot ([BENCHMARK_SPEC.md](BENCHMARK_SPEC.md)). The schema is in
[ITEM_SCHEMA.md](ITEM_SCHEMA.md).

## 1. Ground rules

1. **Write it yourself, from scratch.** No AI tool is used to write, solve,
   check or reword an item, and nothing is copied or paraphrased from a past
   paper, NCERT text, coaching material or website (B3). You declare both on
   every item (`originality_declaration: true`, `ai_assistance: none`).
2. **Keep items in the private store only** (B4). Never paste item text into
   chat, an issue, a document or any AI tool, Claude included. Share only the
   reports the tools write.
3. **English, text only** (B1, B8). No figures, images or tables that need
   layout. LaTeX is fine.
4. **One track per item.** A question that suits two tracks becomes two items,
   each classified for its own track.
5. **Write to the blueprint.** Take the chapter from the blueprint's draw for
   your track and subject. A swap needs a written reason in the blueprint.

## 2. Writing an item, step by step

1. Copy `templates/item-template.yaml` from the store into
   `items/<track>/<family>.yaml` (or `calibration/` for calibration items).
   One file per item family.
2. Choose the cell: subject, chapter from the draw, a topic in that chapter,
   difficulty, question type from the blueprint's type counts.
3. Write the question exactly as a student would see it: stem, options, the
   data needed and the answer format the track uses.
4. Solve it fully, on paper, before writing the key.
5. Write the **reference solution**: every step, in the methods the track
   expects, ending in the final answer. For numeric answers, give
   `answer.numeric.exact`, an exact expression such as `5*sqrt(2)/2`; for
   integer answers, `answer.integer_exact`. `bench check` recomputes both and
   refuses a key that does not match.
6. Fill the metadata: `syllabus_ref`, `pattern_ref`, `marking_ref`,
   `skill`, `expected_solve_minutes`, `cbse_class` (CBSE 11 or 12, matching
   the unit), `language: en`, `rights.register_id`.
7. **Web check.** Search the open web by hand for the item's distinctive
   wording and numbers, at least two searches, and record each query, the
   date and the result. A close match means the item is rewritten or dropped;
   a partial resemblance keeps it, flagged.
8. Run `bench hash <store> --write`, then `bench check <store>`. Fix every
   error. Set `status: submitted` only when the check is clean.

After submission any change makes a new `version`.

## 3. Difficulty, per track (proposal)

Difficulty is judged on the item's own track: a hard CBSE item is not a hard
JEE (Advanced) item, and the four scales are never compared.

| Level | What it means on any track |
|---|---|
| easy | One idea from one chapter, applied directly. A well-prepared student of this track answers it quickly and reliably. |
| medium | Two or three steps, or one idea used in a less direct way. A well-prepared student of this track usually gets it with some work. |
| hard | Several steps or ideas from more than one topic, or a trap that needs care. A well-prepared student of this track may miss it. |

For each track, judge "well-prepared" against that track's own official
pattern and question style. Record `expected_solve_minutes` honestly: the
calibration items compare it with the reviewers' measured times, and this
section will be revised from those numbers.

## 4. The solution standard

- Every step a reviewer needs to follow it, with units carried through.
- The methods of the track: CBSE solutions follow the marking points;
  JEE and NEET solutions may use any valid method a student of that track
  would know.
- For descriptive (CBSE) items: `marking_points`, each with its marks, adding
  up to the item's marks under the official marking scheme.
- For multi-answer items, a line for every option saying why it is right or
  wrong.

## 5. What is not allowed

- Any AI help, at any step.
- Copying or paraphrasing any source, including your own earlier published
  work, unless the register has an entry for it (none in the pilot).
- Items outside the official syllabus map, or outside Classes 11 and 12 for
  CBSE.
- Media, or questions that need a figure to be understood.
- Hand-set splits: `bench assign-splits` sets them.
- More than 10 descriptive items in the CBSE pilot (B11).
- Reviewing or adjudicating your own item.

## 6. Worked example (synthetic)

This example is synthetic, made for this guide; it is not exam content and
not a model for any exam's style.

```yaml
- id: syn-guide-0001
  family_id: syn-guide-fam-0001
  version: 1
  status: submitted
  benchmark_set: A
  split: dev
  track: jee_main
  subject: physics
  chapter: null
  cbse_class: null
  language: en
  syllabus_ref: {map_id: syn-jee_main, unit: syn-physics-u1, chapter: syn-physics-c1,
                 topics: [syn-physics-c1-t1]}
  pattern_ref: syn-pat-numeric
  marking_ref: syn-mark-all
  question_type: numeric
  difficulty: easy
  skill: single_step
  expected_solve_minutes: 2
  stem: '[SYNTHETIC EXAMPLE] A square has side 5 units. Find the length of its diagonal.'
  answer:
    numeric: {value: 7.0711, abs_tol: 0.01, exact: 5*sqrt(2), format: syn-fmt-decimal}
  reference_solution: |
    The diagonal d of a square of side a satisfies d^2 = a^2 + a^2 = 2a^2.
    With a = 5, d = 5*sqrt(2), which is about 7.07 units.
  provenance: {origin: synthetic, author_id: guide, created_on: '2026-12-02',
               originality_declaration: true, ai_assistance: none}
  rights: {status: not_applicable}
  contamination: {label: clean, checked_on: '2026-12-02', content_hash: <from bench hash>}
```

A real item has `origin: original`, a `rights.register_id`, a `web_check`
record and the store's canary in its file's `meta`.

## 7. Calibration items

Before the main batches, the author writes 8 calibration items, 2 per track,
in `calibration/`, timing each step: authoring, solving, verification and
documentation (B5). They are `train` items, never scored (B7). After them,
the guide is corrected, the near-duplicate threshold is tuned, and the
workload is recalculated from the measured times for the owner's approval.
