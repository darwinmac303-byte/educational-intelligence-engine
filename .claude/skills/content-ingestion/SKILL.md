---
name: content-ingestion
description: Rules and procedure for bringing educational content into EIE - origin classes, the rights gate, source attribution, extraction and metadata, intake into the question bank as drafts, and keeping unlicensed copyrighted material out of public banks, training data and external retrieval. Use whenever you import, extract, register or process books, papers, PDFs, notes, question banks or other source material.
---

# Content ingestion and processing

Authoritative design: `docs/CONTENT_PIPELINE.md` (origin classes §1, pipeline §2,
automated checks §3). This skill is the checklist for doing it.

## Hard rules (never relax them to make progress)

1. **Rights before use.** No content advances past source verification without
   `rights_status = cleared`: a licence on file (scope: display, derivative works,
   AI retrieval, AI training; territory; dates) or an owner/contributor agreement.
   Publisher material (Cengage, Arihant, Physics Wallah, ALLEN, Narayana, etc.) is
   **licensed** content: without a signed licence it is research reference only and
   is never copied into the repo, the database, a training set, an embedding index
   or a prompt sent to an external model.
2. **Origin is permanent**: `official_exam`, `licensed`, `owner_authored`,
   `ai_generated`. A paraphrase of an official question is not official.
3. **Traceability**: every item records source (publisher, title, edition, year,
   URL or document hash), licence id, version and review status.
4. **Separation**: keep public/open, licensed, restricted and internally authored
   material in separate storage locations and labels; retrieval and training jobs
   filter by licence flags, never by convention.
5. **Spending**: buying a licence, a paid OCR/API or any service needs the owner's
   approval first.
6. **No real benchmark items in this repository** (owner decision): real EIE-Bench
   items, answers and rights records live in the owner's private repository.
   The pre-write hook blocks `eval/**/private/**` and `*.private.*` paths.

## Procedure for a new source

1. Register the source before touching its content (publisher, author, subject,
   edition, year, URL, licence, permissions, permitted uses). Official syllabi and
   bulletins are *source documents* (URL, retrieval date, file hash), not content.
2. Record rights evidence. Unknown → `rights_status = pending`; stop there. Register the source and its licence in `content/registry/sources.yaml` (`npm run content:check`), extract with `npm run content:ingest`, and export only through `npm run content:export` / `segments_for_use` (ADR-026). Only a rights manager changes `rights_status`; publishing needs an approval from someone other than the author (`question_reviews`).
3. Extract (text, LaTeX for formulae, figures with alt text, chapter boundaries)
   into a structured, reviewable intermediate (YAML/JSON), keeping page references.
   Flag low-confidence OCR for human review rather than guessing symbols.
4. Map to tracks with the `curriculum-mapping` skill; classify chapter/difficulty
   with `question-classification`; mappings are suggestions until a reviewer confirms.
5. Validate: `npm run data:validate`; numerical keys must pass
   `answer-verification`; duplicates by `content_hash`.
6. Intake questions through `ingestQuestion()` (`src/server/questions/ingest-service.ts`)
   or the fixture YAML + `npm run questions:seed` for synthetic seed data. New items
   start as drafts; publication needs human review (and two approvals for
   `ai_generated`).

## Synthetic fixtures

`supabase/seed/fixtures/questions.yaml` is SYNTHETIC, AI-written, unreviewed test
data. `npm run data:validate` fails if a fixture cites an official paper or year.
