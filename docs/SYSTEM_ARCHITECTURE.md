# System Architecture

Status: **Planned** (Phase 0). Nothing in this document is implemented yet.

## 1. Principles

1. **Modular monolith first.** One Next.js app with a strict internal service
   layer. Split out services only when a measured need appears (load,
   language, team). This keeps cost and operational burden low.
2. **Postgres is the system of record** for users, curriculum, questions,
   attempts, analytics *and* vectors (pgvector). No separate vector DB,
   queue or cache until measurements justify one.
3. **Security in the database.** Row Level Security is the last line of
   defence; the service layer is the first.
4. **AI is a dependency, not the core.** The model sits behind a gateway so
   it can be swapped, routed, cached and evaluated.
5. **Data over code** for anything that changes yearly: syllabi, exam
   patterns, marking schemes.

## 2. High-level component diagram

```
                     ┌──────────────────────────── Vercel ───────────────────────────┐
 Browser (mobile-first)│  Next.js App Router                                         │
   │  RSC / Client      │   ├─ app/ (pages, route handlers, server actions)           │
   │  components        │   │       │ thin: auth check → Zod validate → call service  │
   ▼                    │   ▼                                                         │
 HTTPS ───────────────► │  src/server/  (service layer, the only business logic)      │
                        │   ├─ auth        ├─ curriculum   ├─ questions               │
                        │   ├─ exams       ├─ analytics    ├─ recommendations         │
                        │   ├─ tutor       ├─ ads          └─ admin                   │
                        │   └─ ai/ (gateway: routing, caching, cost metering, safety) │
                        └──────────┬───────────────────────────┬──────────────────────┘
                                   │ supabase-js (user JWT →    │ HTTPS
                                   │ RLS) / service role (server│
                                   ▼ only, audited)             ▼
                 ┌──────────── Supabase ────────────┐   ┌── Model providers ──┐
                 │ Postgres + pgvector + pg_trgm    │   │ LLM APIs (routed)   │
                 │ Auth  · Storage · RLS            │   │ Embedding API       │
                 │ pg_cron / queue table (jobs)     │   └─────────────────────┘
                 └──────────────┬───────────────────┘
                                │ job rows
                                ▼
                 ┌──────── workers/ (Phase 3+) ─────────┐
                 │ ingestion · chunking · embedding     │
                 │ question validation · verification   │
                 │ (Python sandbox: ADR-008 PROPOSED)   │
                 └──────────────────────────────────────┘
                 eval/ — offline model + retrieval evaluation harness
```

The worker language is not decided: Python (SymPy/NumPy) for `workers/` is
PROPOSED in ADR-008 and NOT APPROVED. ADR-008 was accepted for `eval/` only
on 2026-12-01: the offline evaluation harness there is Python 3.12, is never
deployed and is never imported by the app (`docs/eval/HARNESS.md`).

## 3. Request paths

### 3.1 Normal page/API request
1. Middleware refreshes the Supabase session cookie (`@supabase/ssr`).
2. Route handler / server action reads the user from the session.
3. Input validated with Zod.
4. Service function executes using a **user-scoped** Supabase client, so RLS
   applies. Service-role client is used only for explicitly listed admin or
   system operations, never with unvalidated input.
5. Typed result mapped to response.

### 3.2 Exam attempt (reliability-critical)
- `start_attempt` creates an `exam_attempts` row with server `started_at`
  and computed `deadline_at`. The question set is frozen into
  `attempt_questions` so later edits to the bank cannot change a live exam.
- Each answer change is an **idempotent upsert** keyed on
  `(attempt_id, question_id)` with a client sequence number; stale writes
  (lower sequence) are ignored. The client also keeps a local queue
  (`localStorage`, one entry per question, newest wins, key
  `eie:answers:<attemptId>`) and retries when the browser comes back
  online, every 15 seconds and before submitting, so a network drop never
  loses work (student website, 2026-12-09; E2E `exam-offline.spec.ts`).
- Timer shown to the student is derived from server `deadline_at`; the
  server rejects answers after the deadline plus a grace window
  (**PROPOSED: 30 seconds, NOT APPROVED**; finalised in Phase 8 and recorded
  in an ADR). How to treat an answer made before the deadline but delivered
  after it (for example after a network outage) is OPEN for Phase 8
  (`DATABASE_SCHEMA.md` §6.1).
- Each answer keeps its answer-submission time separately from the time
  the server received it (APPROVED, 2026-11-28), so offline answers can be
  assigned to the right study session (`AI_ARCHITECTURE.md` §8.1).
- Submit is a single Postgres function (transaction) that locks the attempt
  row, marks it submitted, scores it with the frozen marking scheme, and
  writes results. Calling it twice is harmless.
- Auto-submit for expired attempts runs via `pg_cron`.

### 3.3 Tutor question
See `AI_ARCHITECTURE.md` §4. Streams tokens to the client via a route
handler; long verification steps are reported as status events.

### 3.4 Background work
Postgres table `jobs` (or the Supabase `pgmq` extension, evaluated in Phase
3) as the queue. Workers poll with `SELECT … FOR UPDATE SKIP LOCKED`. Workers
run locally or on a free/cheap host during development; production hosting
for workers is a Phase 6 decision with a cost estimate.

## 4. Module boundaries

| Module | Owns | Must not |
|---|---|---|
| auth | profiles, roles, consent | touch exam data |
| curriculum | tracks, classes, subjects, chapters, topics, concepts, mappings | know about students |
| questions | questions, options, answers, explanations, sources, review state | score attempts |
| content (`src/server/content`) | source registry, licences, content tiers, extraction pipeline, rights-filtered exports (`CONTENT_PIPELINE.md` §6) | publish questions directly; release any segment except through `segments_for_use` / `exportSegments` |
| exams | exam templates, sections, attempts, responses, scoring | compute long-term analytics |
| analytics | aggregates, mastery estimates, weakness detection; keeps preliminary results separate from confirmed results | modify attempts |
| recommendations | next-activity suggestions, generated from confirmed results only (see the rule below) | call LLMs for ranking without cache |
| tutor | conversations, messages, tutor workflow | write to question bank |
| knowledge (`src/server/knowledge`) | Knowledge Layer schemas, loader, integrity checker, seed generation (ADR-031); canonical files in `knowledge/` | write entries from the app; treat a draft as reviewed |
| engine contract (`src/server/engine/qr`) | Question Representation, SolutionGraph and their invariants (ADR-030) | let one engine overwrite another's part; mark an answer verified without two independent checks |
| ai | model gateway, embeddings, retrieval, verification clients | contain product logic |
| ads | placements, flags, policy enforcement | read performance data |
| admin | review workflows, audit log | bypass audit |

**Recommendations rule (APPROVED by the owner, 2026-11-29).** The
recommendations module:
- generates recommendations from confirmed results only;
- never automatically uses preliminary results;
- keeps preliminary analytics separate from confirmed results;
- never bypasses the approved evidence requirements
  (`PRODUCT_SPECIFICATION.md` §4.7).

## 5. Environments

| Env | App | DB | Notes |
|---|---|---|---|
| local | `next dev` | Supabase CLI local stack (Docker) | Default for development; free |
| preview | Vercel preview per PR | Supabase dev project (the one already created) | Seed data only |
| production | Vercel | Separate Supabase project | Created only with owner approval at Phase 13 |

## 6. Observability

Phase 1: structured logs (Vercel log drains not needed yet), `ai_usage`
table recording tokens, latency, cost and cache hits per request. Error
tracking (e.g. Sentry free tier) is proposed for Phase 12 and will be
recorded as an ADR before adoption.

## 7. Scaling path (only when measured)

1. Indexes + query tuning → 2. Supabase compute upgrade → 3. read replicas
for analytics → 4. move heavy aggregates to materialised views/cron →
5. Redis-class cache for hot reads → 6. split workers into a separate
service → 7. dedicated vector store only if pgvector recall/latency fails
targets at our corpus size.

## 8. Public curriculum API (v1, Phase 1 M2)

Read-only JSON, `{ data }` or `{ error: { code, message } }` with the HTTP
status from the service error code. RLS applies; no sign-in needed.

| Endpoint | Returns |
|---|---|
| `GET /api/v1/curriculum/tracks` | Each track with its syllabus versions, status and known gaps |
| `GET /api/v1/curriculum/tracks/{TRACK}/syllabus[?version=CODE]` | The current (or named) version as subject → class → unit → chapter → topic, with sources and counts |
| `GET /api/v1/curriculum/subjects` | Shared subjects and the tracks that use each |
| `GET /api/v1/curriculum/chapters/{code}` | A chapter, its topics and every syllabus version that maps it |


## 9. JEE short notes (2026-12-11, ADR-037 Proposed, preview only)

Static chapter PDFs in `content/study-notes/jee/` (built by
`scripts/build-study-notes.ts` from the owner's subject PDFs) with a Zod-
validated `manifest.json` (`src/lib/study-notes/manifest.ts`). The service
`src/server/study-notes/` reads the manifest, applies access (signed in,
active, JEE enrolment, preview flag) and serves only manifest-listed files,
checking their SHA-256, through `GET /api/v1/study-notes/{subject}/{slug}/file`.
Pages under `src/app/(student)/study/` form Subject → Learning options →
Short Notes → Chapter → Reader; the reader (`src/components/study/PdfViewer.tsx`)
renders with pdf.js in the browser. No database tables. Quiz routes are
reserved (`src/lib/study-notes/navigation.ts`) and will key on the same
chapter ids.
