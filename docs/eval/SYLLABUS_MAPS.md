# Syllabus and pattern maps

Status: **Draft maps for CBSE 2026-27, JEE (Main) 2027 and NEET (UG) 2026 are
implemented and validated. None is confirmed yet.** The JEE (Advanced) map does
not exist: its official documents have not been collected.

Every item's `syllabus_ref`, `pattern_ref` and `marking_ref` must point into
one of these maps, so coverage is counted against the official syllabus and a
typo cannot invent a chapter. The maps hold names, ids and page references
only. The official documents themselves are cited, never copied into this
repository.

## Files

| File | Map id | Exam cycle | Holds | Status |
|---|---|---|---|---|
| `eval/syllabus/cbse.yaml` | `cbse-2026-27` | CBSE 2026-27 | Physics, Chemistry, Mathematics, Biology; Classes 11 and 12: 59 units, 105 chapters, 151 topic entries. **No pattern yet.** | draft |
| `eval/syllabus/jee_main.yaml` | `jee_main-2027` | JEE (Main) 2027 | Mathematics, Physics, Chemistry: 54 units, 148 topic entries; Paper 1 pattern, 2 marking schemes, 1 answer format | draft |
| `eval/syllabus/neet.yaml` | `neet-2026` | NEET (UG) 2026 | Physics, Chemistry, Biology: 50 units, 165 topic entries; pattern and marking | draft |
| (none) | | JEE (Advanced) | Needs the official syllabus and information brochure | not started |

## Sources

All documents were supplied by the owner on 2026-12-01. Each map records the
URL, publisher, exam cycle, retrieval date, size and SHA-256 of every source,
and `python -m eie_eval bench hash-source FILE…` reproduces the hashes.

| Source id | Document | Publisher | Pages | SHA-256 (first 16) |
|---|---|---|---|---|
| `jm27-syllabus` | JEE (Main) 2027 syllabus | National Testing Agency | 17 | `823ec5afaf30f19d` |
| `jm27-bulletin` | JEE (Main) 2027 Information Bulletin (pattern: page 17, §2.4) | National Testing Agency | 93 | `c2532df2a228836e` |
| `neet26-syllabus` | NEET (UG) 2026 syllabus (NMC UGMEB notice of 22-12-2025) | National Medical Commission | 18 | `8b16375b6143a297` |
| `neet26-bulletin` | NEET (UG) 2026 Information Bulletin (pattern: chapter 4, §2) | National Testing Agency | text copy | `7fe3e759901c3167` |
| `cbse27-physics` | Senior Secondary curriculum 2026-27, Physics | CBSE | 23 | `9e32271cf5a86caa` |
| `cbse27-chemistry` | Senior Secondary curriculum 2026-27, Chemistry | CBSE | 15 | `5610f09d357d3ccc` |
| `cbse27-maths` | Senior Secondary curriculum 2026-27, Mathematics | CBSE | 12 | `5bf4105d4076189f` |
| `cbse27-biology` | Senior Secondary curriculum 2026-27, Biology | CBSE | 15 | `3a5767515b41b12b` |

The full hashes, URLs and sizes are in each map's `sources` list. The NEET
bulletin arrived as a text file rather than the PDF; its hash is of that
text file, and the map says so. A PDF copy should replace it before the map
is confirmed.

## How a map is built

1. The owner supplies the official document; its SHA-256 and size are
   recorded.
2. `pdftotext -layout` turns each PDF into text. This is a drafting aid on
   the drafting machine only: it is not a project dependency and nothing in
   CI or the harness needs it.
3. `eval/syllabus/tools/draft_maps.py <text-folder>` (text files named
   `<sha256>.txt`) parses units, chapters and topics and writes the three
   maps. The parser checks the expected number of units per subject and stops
   on any difference. Pattern and marking entries are typed into the script
   from the bulletin's own words, with page and section.
4. `python -m eie_eval bench validate-map eval/syllabus/*.yaml` validates the
   result: unique ids, every cited source listed, real sources hashed, and a
   confirmed map carrying who confirmed it and when.

### How the documents map to units, chapters and topics

- **JEE (Main) and NEET** list units only. Each unit becomes one chapter with
  the id `<unit id>-c1`, and the unit's text is split into topic entries at
  its own separators. So in these maps the per-chapter cap of the blueprint
  is a per-unit cap.
- **CBSE Physics and Biology** list chapters under units; ids are
  `cbse-<subject>-<class>-c<nn>`. **CBSE Mathematics** numbers chapters inside
  each unit; ids are `<unit id>-c<nn>`. **CBSE Chemistry** lists units only,
  mapped one chapter per unit.
- Topics the curriculum marks for **formative assessment only** are left out
  (Chemistry 11 and 12, Mathematics 11, Biology 11 and 12). Biology's
  "Topics excluded" lists are recorded in the map's notes.
- **Known limits of extraction:** some topic entries are long (one JEE Main
  Chemistry entry is about 950 characters); CBSE Mathematics formulas lose
  their layout. The PDF page cited for each unit is the authority.

## Patterns recorded so far

| Track | Pattern | Marking |
|---|---|---|
| JEE (Main) 2027, Paper 1 | Per subject: Section A, 20 multiple-choice questions (`mcq_single`); Section B, 5 questions answered as a numerical value, "the correct integer value … rounded off to the nearest integer" (`integer`) | +4, −1, 0 for both sections |
| NEET (UG) 2026 | 180 multiple-choice questions, four options, a single correct or best answer: Physics 45, Chemistry 45, Biology (Botany and Zoology) 90 (`mcq_single`) | +4, −1, 0 |
| CBSE 2026-27 | **Not recorded.** The curricula give unit marks but no question types; the sample question papers and marking schemes are needed. | |

Two mappings onto the schema's question types are proposals for the owner to
confirm: JEE Main Section B as `integer`, and NEET as a single `mcq_single`
pattern over all three subjects.

## Confirming a map

A map is used for real items only when `status: confirmed`, which needs
`confirmation: {confirmed_by, confirmed_on}`. Only the owner confirms a map,
after checking it against the documents. `bench check` refuses real items
that cite a draft map once they are submitted (B9). When a new official
document appears, the map gets a new exam cycle and is checked again; a
changed map changes its hash, and `bench coverage` warns that the blueprint
was drawn from an earlier version.
