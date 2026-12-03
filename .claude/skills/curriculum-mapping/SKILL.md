---
name: curriculum-mapping
description: Mapping content and questions to the CBSE, JEE Main, JEE Advanced and NEET syllabi - per-track syllabus maps with cited official sources, topic codes, the curriculum seed, explicit cross-track mapping, and draft vs confirmed status. Use when editing syllabus maps, mapping a question or chapter to tracks, or checking curriculum coverage.
---

# Curriculum and syllabus mapping

Design: ADR-021 (shared catalogue plus per-version track syllabi),
`docs/DATABASE_SCHEMA.md` (curriculum tables), `src/lib/curriculum/syllabus-map.ts`
(the schema every map must pass).

## Principles

- **Tracks are separate.** A chapter that appears in two syllabi is two mappings,
  each explicit, with its own topic code and difficulty. Never infer that NEET
  covers what JEE Main covers, or that CBSE class/depth equals JEE depth.
- **Every syllabus entry cites an official source** (`sources:` in the map: URL,
  publisher, retrieval date, document hash). No source, no entry.
- **Draft until confirmed.** Maps have `status: draft | confirmed`; only the owner
  confirms (the 2026-27 CBSE, JEE Main 2027 and NEET 2026 maps are awaiting
  confirmation; JEE Advanced documents are not collected yet). Do not mark a map
  confirmed, and do not invent JEE Advanced content.
- Changes to a syllabus version create a new version; old attempts stay linked to
  the version they used.

## Procedures

**Edit a syllabus map** (`eval/syllabus/<track>.yaml`, on branches that have them):
1. Change the YAML against the official document; keep codes stable
   (renaming a topic code breaks question mappings).
2. `npm run data:validate` (schema), then `npm run curriculum:seed` and commit the
   regenerated `supabase/seed/curriculum.sql` (never hand-edit it; the hook blocks it).
3. `bash scripts/dev/db-local.sh reset && npx supabase test db` (04_curriculum tests).

**Map a question**: in fixtures, set `tracks: { CBSE: <topic>, JEE_MAIN: <topic>, ... }`
with real topic codes from the seed (`grep -n "<keyword>" supabase/seed/curriculum.sql`).
Use `auto` only for real intake. While the classifier release gate is closed (`CLASSIFIER_RELEASE_GATE.met = false`), `auto` returns a suggested topic and stores nothing; a human confirms by naming the topic.

**Verify coverage or a mapping independently**: delegate to the `curriculum-auditor`
agent with the map or question codes; it checks each claim against the cited source.
