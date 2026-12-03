# EIE Knowledge Layer

Canonical, reviewed files for the Knowledge Layer (ADR-030,
`docs/PHASE1_APPROVAL.md` §3). The database mirrors them through
`supabase/seed/knowledge.sql` (`npm run knowledge:seed`). Checks:
`npm run data:validate` (schema, cross-references, dimensions, track maps,
review rules).

| File | Store |
|---|---|
| `sub-concepts.yaml` | Sub-concepts under the concept library (`src/server/engine/concepts/library.ts`) |
| `concept-graph.yaml` | Prerequisite and "explains" edges between concepts |
| `formulas.yaml` | Formula library: expression, variables with units, validity conditions, per-track teaching map |
| `constants.yaml` | Physical constants with their published source |
| `elements.yaml` | Chemical data: standard atomic weights |
| `fact-cards.yaml` | Short factual statements in EIE's own words |
| `misconceptions.yaml` | Common wrong ideas per concept, with corrections |
| `solution-bank.yaml` | Verified solution graphs (filled from P1-M4/M5) |

Rules:

- Every entry has `id`, `version`, `status`, `provenance`, `permittedUses`
  and `reviews`. Change an entry by raising its `version`.
- `status` moves past `agent_prechecked` only with two `accept` reviews by
  different people: the owner, or reviewers the owner lists in
  `reviewers.yaml` (owner-controlled). Each review records the entry
  `version` and `contentHash` it saw (`npm run knowledge:review-stub -- <id>
  <reviewer> <outcome>` prints one), so editing an entry voids its reviews.
  Only each reviewer's latest outcome counts; `adjudicated` needs the
  owner's accept. An agent never reviews and never edits `reviewers.yaml`.
- Entries drafted by Claude are `draft` with `author: agent:claude`. They
  are used inside the engine in development and tests only; nothing is
  shown to students until it is `approved`.
- Effective uses = `permittedUses` ∩ the active licence of `provenance.source`
  in `content/registry/sources.yaml`. The `eie-engineering-knowledge`
  licence is a draft awaiting the owner, so today the effective uses are
  none.
- `taughtIn` maps a track to that track's own chapter codes. It is checked
  against the track's syllabus and concept cards. JEE Advanced stays unmapped
  until its official documents are supplied.
- No text from NCERT, publisher or coaching books. Facts are written in
  EIE's own words.
