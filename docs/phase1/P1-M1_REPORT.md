# P1-M1 report — Contracts and knowledge schemas

Date: 2026-12-03. Milestone of `docs/PHASE1_APPROVAL.md` §5 (ADR-030).
Status word: **Implemented, tested** (engineering). No educational release
gate is claimed: every knowledge entry is a draft awaiting two independent
human reviewers.

## What was built

| Part | Where |
|---|---|
| Question Representation (QR), SolutionGraph, verdict, explanation, complexity, provenance and run trace | `src/server/engine/qr/types.ts` |
| Contract rules: stable id, graph validity (inputs, refs, free variables, cycles), "verified" needs two passing checks by different methods, explanations only from verified graphs, AI content never displayable, engines write only their own part once, provenance only narrows | `src/server/engine/qr/invariants.ts` |
| Knowledge Layer schemas with the §3.2 envelope (id, version, status, provenance, permitted uses, reviews) for sub-concepts, concept graph, formulas, constants, elements, fact cards, misconceptions, verified solution bank | `src/server/knowledge/schema.ts` |
| Dimensional analysis over engine expressions | `src/server/knowledge/dimensions.ts` |
| Loader (with a content hash as the knowledge version) and integrity checker | `src/server/knowledge/load.ts`, `check.ts` |
| Canonical pilot files | `knowledge/*.yaml` |
| Database mirror with RLS: `knowledge_entries`, `knowledge_track_map`, `concept_edges`, `question_concepts` | `supabase/migrations/20261203100000_knowledge_layer.sql` |
| Generated seed, checked for staleness in `check:quick` | `scripts/build-knowledge-seed.ts` → `supabase/seed/knowledge.sql` |

## Pilot content (all `draft`, author `agent:claude`)

84 entries: 7 sub-concepts, 16 formulas, 17 constants (CODATA 2018), 35
elements (IUPAC abridged atomic weights), 5 biology fact cards, 4
misconceptions; 12 concept-graph edges; solution bank empty (filled from
P1-M4/M5). Constant and atomic-weight values were written from the agent's
knowledge of the published tables and **must be checked by a human against
the cited source** before any review status changes.

## Results

| Check | Result |
|---|---|
| Schema + integrity checker on the pilot files | 0 errors, 0 warnings |
| Unit tests for QR invariants, dimensions and the knowledge checker | 51 / 51 pass; each checker rule is shown to fire on a mutated copy of the real files |
| pgTAP (all files, local) | 197 / 197 pass, 25 in `12_knowledge_layer`; CI runs the same suite on the PR head |
| Guardrail tests | all pass (`node --test scripts/guardrails/*.test.mjs`); new: review records in any YAML spelling are flagged in agent commits, and a PR touching them (or a knowledge file whose diff GitHub omits) is never self-merged |
| Seed integrity | every mapped chapter exists (the seed raises if a row would be dropped) |

### Per track (explicit `taughtIn` maps, checked against each track's own syllabus and concept cards)

| Track | Formulas mapped | Fact cards mapped | Chapters touched |
|---|---|---|---|
| CBSE | 16 | 5 | 15 |
| JEE Main | 16 | 0 (biology not in JEE) | 11 |
| JEE Advanced | 0 | 0 | 0 — no syllabus map yet; any mapping is refused |
| NEET-UG | 14 (no mathematics) | 5 | 11 |

There are no dev or blind accuracy numbers for this milestone: it builds
contracts and data, not an engine that answers. EIE-01 (P1-M2) is the first
milestone with an accuracy measurement.

## Independent review and fixes

An independent code-reviewer agent reviewed the first version and found two
high-severity issues, both fixed before merge; a second review of the fixes
found no remaining high-severity issue and two guardrail bypasses, also fixed:

- **Verdicts could be "verified" without a value check.** Now a verified
  verdict needs at least one passing check that establishes the value
  (recompute, alternative route, back-substitution, symbolic equivalence or
  key comparison), and it records the hash of the graph it judged; editing
  the graph afterwards voids it. An answer node must be derived from inputs.
  That a recompute is truly independent of the solver is tested in P1-M4.
- **Review records were not bound to anything.** Each review now records the
  entry version and content hash it saw (a later edit voids it), reviewers
  must be on the owner-controlled `knowledge/reviewers.yaml` (empty today,
  so no review counts yet), only each person's latest outcome counts, and
  `adjudicated` needs the owner. A guardrail flags agent commits (by their Claude trailers) that add
  review records or change the reviewer list, and the merge script never
  self-merges a PR whose diff touches them. These are mechanical checks, not a security
  boundary; the owner's review of such PRs is the real control.

Medium and low findings were also fixed: an empty write by an engine now
counts as its one write; licences with start or expiry dates are refused
until read-time licence checking exists; the database counts only accepting
reviewers; the track-map guard ignores superseded syllabus versions;
`confirmed_by` is always the confirming user and an engine suggestion cannot
be relabelled; `owner_authored` needs the owner as author; solution-graph
references must point at the right store; R, F and σ are stored at full
double precision.

## Rights

Agent-drafted knowledge is registered under the source
`eie-engineering-knowledge`, whose licence is a **draft** awaiting the owner.
Until the owner activates it, effective uses are none: nothing can be shown
to students, and the database constraint refuses a displayable unreviewed
agent entry. CODATA and IUPAC are registered as `official_public` with no
licence row yet, so they also permit nothing until a rights decision.

## Open items

- Owner: decide the `eie-engineering-knowledge` licence (which uses EIE's
  own engineering knowledge may have) and the CODATA/IUPAC terms.
- Reviewers (once recruited): check constants and atomic weights against
  the sources, then review formulas, fact cards and misconceptions.
- JEE Advanced mapping waits for its official documents.
