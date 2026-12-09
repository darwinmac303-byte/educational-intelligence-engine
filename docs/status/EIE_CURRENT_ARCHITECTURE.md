# EIE Current Architecture and Integration Status

**Date:** 2026-12-09, `main` at `a45146f`. Companion to
`EIE_MASTER_STATUS_REPORT.md`. This describes **what exists in code**, how
it connects, and what is only designed. Status words follow CLAUDE.md §5.1
(*Planned → In progress → Implemented → Tested → Production ready*).
Nothing is Production ready. "Tested" means automated tests pass on the
local stack; it never means educationally correct.

Design documents this summarises: `SYSTEM_ARCHITECTURE.md` (Phase 0
target), `architecture/PLATFORM_ARCHITECTURE.md` (platform),
`architecture/ENGINE_INTEGRATION.md` (engine integration, design only),
`decisions/VERIFICATION_ARCHITECTURE.md` (verification, for decision),
`DATABASE_SCHEMA.md`, `SECURITY.md`.

---

## 1. The whole system on one page

```
                        ┌────────────────────── One Next.js app (local only; nothing hosted) ──────────────────────┐
 Browser ──HTTPS──►     │  src/proxy.ts: session refresh, cross-site write refusal                                  │
                        │                                                                                           │
                        │  (public)  /  /login  /curriculum/*          ← no user data                               │
                        │  (student) /dashboard /practice /attempts/*  ← page guard + RLS                           │
                        │  /admin/** overview, exams, knowledge, engine, library, questions, audit                  │
                        │            ← guardAdminPage + permission check in service + security-definer SQL + RLS   │
                        │  /api/v1/* curriculum, questions, attempts, analytics, engine/classify (thin handlers)    │
                        │                     │                                                                     │
                        │                     ▼                                                                     │
                        │  src/server/  (service layer, the only business logic; Result types)                      │
                        │   auth authz curriculum questions exams analytics content intake admin platform           │
                        │   knowledge review                                                                         │
                        │   engine/  ── deterministic TypeScript, no model ──────────────────────────────┐          │
                        │     older core (2026-12-02): expr, units, verify (answer keys), symbolic,     │          │
                        │        classify (BM25), question-classifier v3, weakness, difficulty          │          │
                        │     Phase 1: understand (EIE-01), integrate (EIE-02 v4), solver (EIE-03),    │          │
                        │        cas, verifier (EIE-04), explain (EIE-05), complexity (EIE-06), qr      │          │
                        └─────────────────────┬──────────────────────────────────────────────────────────┴──────────┘
                                              │ supabase-js: user JWT (RLS) / service role (server only)
                                              ▼
                     ┌──────────── Local Supabase (Docker) ────────────┐        Files outside the app
                     │ Postgres 17: 19 migrations, RLS on every table   │        knowledge/*.yaml  (canonical KL)
                     │ Auth (sign-up closed) · Storage (private intake) │        content/registry/*.yaml
                     │ audit_log (append-only)                          │        eval/ (Python harness, offline)
                     │ no pgvector, no pg_cron, no queue                │        review store (owner's machine)
                     └──────────────────────────────────────────────────┘        project-files quarantine (PDFs)

 Not present: model providers, AI gateway, workers/, embeddings, ads module, hosted project, Vercel.
```

## 2. Component status

### 2.1 Frontend and application

| Part | Where | Status |
|---|---|---|
| Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4 | `src/app`, `package.json` | Implemented |
| Design system (tokens with WCAG AA contrast tests, AppShell, SideNav, PageHeader, Panel, StatTile, Badge, EmptyState, ProgressBar, Icon) | `src/components/`, `src/lib/design/` | Tested (PF-1) |
| Route groups `(public)`, `(student)`, `/admin` with separate layouts and navigation | `src/app/` | Tested |
| API v1 route handlers (11) | `src/app/api/v1/` | Tested (integration + E2E) |
| Security headers (nosniff, referrer policy, frame deny, permissions policy) | `next.config.ts` | Implemented; **no Content-Security-Policy header at all** (nonce-based CSP is policy only) |

### 2.2 Backend (service layer)

`src/server/` modules return typed `Result` values; route handlers map them
to HTTP codes; Zod validates every input. Business logic is not in routes.

| Module | Purpose | Status |
|---|---|---|
| `auth`, `authz` | Sessions, sign-in, registration refusal, roles → permissions (SQL/TS parity test) | Tested |
| `curriculum` | Tracks, subjects, chapters, syllabus versions | Tested |
| `questions` | Ingestion of drafts, placement **suggestions** (`placement.ts`) | Tested |
| `exams` | Attempts, answer normalisation, grading via DB | Tested |
| `analytics` | Per-track evidence, weakness lists | Tested; thresholds provisional |
| `content` | Source registry, licences, extraction (Poppler, Tesseract), exam source registry checks | Tested on synthetic material |
| `intake` | Manual material intake (PF-4) | Tested |
| `admin`, `platform` | Admin aggregates, exam configuration, engine status | Tested |
| `knowledge` | Knowledge Layer loader, checker, seed | Tested |
| `review` | Reviewer infrastructure (file store) | Tested on synthetic data |
| `engine` | See §2.6 | Tested on development data |
| `ai/`, `tutor/`, `ads/`, `recommendations/` (named in `SYSTEM_ARCHITECTURE.md`) | — | **Not built** |

### 2.3 Database and Supabase

- **Local only.** 19 migrations (`supabase/migrations/`), seeds for
  curriculum, marking schemes, knowledge and 36 synthetic questions. No
  hosted project, so no backups or point-in-time recovery.
- **Main table groups:** identity (`profiles`, `user_roles`,
  `student_track_enrollments`, `feature_flags`, `audit_log`); reference
  (`education_boards`, `exam_tracks` with `status`, `classes` 9–12 and
  dropper); curriculum (subjects, chapters, topics, syllabus versions,
  per-track maps); question bank (questions with origin, rights,
  workflow, version, content hash; options, answers, explanations, topic
  and track maps, reviews); attempts (marking schemes, attempts,
  responses, results); knowledge sources (sources, licences per use,
  source documents, segments, `segments_for_use()`); Knowledge Layer
  mirror; exam configurations (versioned, immutable); material intake
  (uploads, classifications, rights, extraction runs, approvals).
- **Extensions:** `pgvector` is **not** enabled (ADR-002 names it; ADR-028
  embeddings deferred).
- **Tests:** 19 pgTAP files, **402 checks pass** (2026-12-09).

### 2.4 Authentication and authorisation

| Control | Status |
|---|---|
| Supabase Auth with `@supabase/ssr` cookies; email + password; Google PKCE | Tested (Google round trip needs the owner's OAuth client) |
| Registration closed (`enable_signup: false`, service refusal, no form) | Tested (unit + E2E) |
| Email confirmation required; minimum password length 8 | Implemented |
| Roles: student, contributor, reviewer, senior_reviewer, rights_manager, content_admin, support, analyst, super_admin | Tested |
| Roles granted only by the service role; every change audited | Tested |
| Named permissions; `guardAdminPage`, `requireStaff`, `private.has_permission` | Tested |
| MFA for staff (ADR-003 requires it) | **Not built** |
| Password recovery | **Not built** |
| Rate limiting (app level) | **Not built** |
| Re-authentication for sensitive admin actions | **Not built** |

### 2.5 Row-level security

RLS is enabled on every public table (`01_rls_enabled` fails otherwise).
Per-role suites cover identity, curriculum, questions, attempts, knowledge
sources, rights bypasses, exam integrity, publication review, source
visibility, Knowledge Layer, admin access, admin overview, exam
configuration and the three intake slices. Students read only their own
attempts and analytics; staff see student data only as suppressed
aggregates through security-definer functions; `audit_log` is closed to
every client and append-only even for the service role. Known holes:
service-role writes skip the publication trigger and are not audited
(risk register S-3).

### 2.6 The engine (`src/server/engine/`)

Deterministic TypeScript, no model, no network. Two generations coexist.

| Capability | Code | Version | Used by | Status |
|---|---|---|---|---|
| Expression parsing and evaluation, units, tolerance | `expr/`, `units.ts`, `numeric.ts` | 2026-12-02 core | Student answer normalisation (`exams/normalize.ts`), Phase 1 engines | Tested |
| Answer-key verification ("verify" of the older core) | `verify.ts`, `solve.ts`, `symbolic.ts` | 2026-12-02 core | Question ingestion, fixture keys (34/36 verified by computation) | Tested. **Not the EIE-04 verifier** |
| Syllabus classification | `classify.ts` (BM25), `question-classifier.ts` (v3), `concepts/` | v3 | `placement.ts` (suggestions), `/api/v1/engine/classify` (advisory) | Tested; `CLASSIFIER_RELEASE_GATE.met = false` |
| Weakness detection, difficulty heuristic | `weakness.ts`, `difficulty.ts` | 2026-12-02 core | Student dashboard analytics | Tested; thresholds provisional |
| Question Representation contract | `qr/` | ADR-030 | All Phase 1 engines | Tested |
| EIE-01 understanding | `understand/` | `eie-01/4` | Evaluation only | Tested on dev; gate not met |
| EIE-02 concept identification (with solved evidence, topic tags, concept graph) | `integrate/classify-solved.ts` | `eie-02/4` | Evaluation only | Tested on dev; gate not measured |
| EIE-03 solving | `solver/`, `cas/` | `eie-03/7`, `eie-cas/3` | Evaluation only | Tested on dev; gate not met |
| EIE-04 verification | `verifier/` | `eie-04/10` | Evaluation only | Tested on dev; gate not met; ADR-032 default on |
| EIE-05 explanation + faithfulness | `explain/` | `eie-05/1`, `eie-05-faith/2` | Evaluation only | Tested on dev; no human ratings |
| EIE-06 complexity + ranking statistics | `complexity/` | `eie-06/2` | Evaluation only | Tested; gate not measured |
| Provider interface for models | `provider.ts` | — | Nothing | Interface only; no provider |

**How the engine reaches users today:** only through placement
suggestions for staff ingestion, the advisory classify API, answer
normalisation and the dashboard's weakness analysis. Phase 1 engines
(EIE-01, 03, 04, 05, 06) run only in tests and `scripts/evaluate-*.ts`.

**Engine boundary:** ESLint forces imports through `@/server/engine`
(the entry point). It does not stop routes from importing the engine;
`/api/v1/engine/classify` does so directly.

**Tracks in the engine:** `QR_TRACKS` hard-codes the four codes in
`qr/types.ts`. The engine does not read `exam_configurations` (ADR-033
item 3 not built).

### 2.7 Knowledge Layer

Canonical YAML in `knowledge/` (9 stores), integrity checker
`src/server/knowledge/check.ts`, generated seed
`supabase/seed/knowledge.sql` (`npm run knowledge:seed`), DB mirror with
RLS. 115 draft entries + 12 concept edges; 0 approved; solution bank and
reviewer list empty. Effective uses are computed at seed time as
permitted ∩ licence; no entry currently has any effective use. Promotion
from intake into the Knowledge Layer is blocked (licence decision); a test
asserts no intake path writes knowledge entries.

### 2.8 Question ingestion and understanding

Two paths, not yet joined:

1. **Question bank ingestion** (`src/server/questions/`, `POST
   /api/v1/questions`, `scripts/content-ingest.ts`): validated drafts with
   origin, rights and track; placement by the v3 classifier as a
   suggestion only; publication needs independent approvals (DB trigger).
2. **Document intake** (`src/server/intake/`, `/admin/library`): files →
   classification → rights → extraction record → segments → two
   approvals of the exact version. Segments are not turned into questions
   anywhere yet.

**Parsing and concept identification** (EIE-01, EIE-02) exist only as
engine functions run by evaluation scripts; neither is called on ingested
questions or segments.

### 2.9 Complexity profiling

EIE-06 computes steps, formulas, concepts, algebraic depth and unit
conversions from a solution graph, plus a provisional score. It needs a
solved graph, so it covers only what the solver solves (single-formula
items in practice). The expert-ranking evaluation (Bradley–Terry,
Spearman, bootstrap, planned pairs) is built and waits for human
judgements. Difficulty shown anywhere today comes from the older
heuristic, not EIE-06.

### 2.10 Solving

Plan search over the 35-formula library with the in-house CAS (`eie-cas/3`:
simplification, differentiation, limited integration). Abstains on
multi-step, multi-concept, proof, descriptive, organic and diagram
questions. Indefinite integration is the main CAS gap (15 of 40 in the
ADR-029 comparison). No external library (ADR-029 pending).

### 2.11 Formula and answer verification

| Layer | Exists | Design only (ADR-032 / `VERIFICATION_ARCHITECTURE.md`) |
|---|---|---|
| Numeric recomputation with tolerance; units and dimensions; provenance of givens; target match; validity conditions; closed-vocabulary scope | Yes (`verifier/`) | — |
| Formula clearance list (P1-M8 formulas never verified) | Yes (engineering default) | Clearance state for every formula; release check |
| Symbolic equivalence | Older core (`symbolic.ts`, randomised numeric); CAS in solver | Unified symbolic check in EIE-04 |
| Independent second method (re-solve by another route) | No | Proposed |
| Disagreement handling between solver, verifier and key | Verdict only (verified/unverified/refuted) | Escalation to human review queue |
| "Release verified" (cleared formulas + approved entries + gate met) | No | Proposed |
| Student-facing "correct" | Only from stored keys | Only when release verified |

### 2.12 Evaluation and benchmarking

| Part | Where | Status |
|---|---|---|
| Engine evaluation scripts (understanding, solver, verifier, explanations, complexity, engine) | `scripts/evaluate-*.ts`, `eval/engine/` | Implemented. `eval:engine` baseline stale since 2026-12-02 (fails: 73 "regressions", none a real new defect) |
| Offline harness (providers, scoring, statistics, reports) | `eval/eie_eval/` (Python 3.12) | Tested (408 tests, 97 % coverage); mock providers only |
| EIE-Bench v1 | `eval/` schema, blueprint, `bench` tools | Tooling only; 0 real items |
| Blind discipline | `EIE_BLIND_EVAL=1`, hashes, spent-set list | Implemented; agent read-block hook not built |

### 2.13 Reviewer infrastructure

`src/server/review/` + `scripts/review.ts`: reviewer registry, blind-set
assignment and packets, response collection, agreement statistics
(Fleiss' kappa for items rated twice, and raw agreement), adjudication, freeze manifests,
reports, audit log, workload. Runs on the owner's machine; store outside
git; synthetic-only tests. No reviewer appointed.

**Four separate review mechanisms exist** (risk T-2): Knowledge Layer
reviews (YAML + DB), question publication reviews (DB trigger), intake
approvals (DB, version-bound), evaluation reviews (file store). A fifth
(question version approvals) is half-drafted on the paused branch.

### 2.14 Examination configurations

`exam_configurations` (versioned, immutable once published, audited,
validated: class levels, formats, syllabus version, marking scheme codes,
answer rules). Separate steps to publish, put into use, and change track
status. Track status `planned / internal / beta / active / retired`:
CBSE, JEE Main, NEET (UG) are `internal`; JEE Advanced is `planned`;
none is `active`. Internal tracks are visible only to synthetic accounts
and staff. CBSE configurations may name classes 8–12. Editor at
`/admin/exams/[track]` (`exams.configure`, super admin only). **Not
built:** the engine reading configurations; release flags per capability
and track.

### 2.15 Admin dashboard and student application

See `EIE_MASTER_STATUS_REPORT.md` §3 for page-by-page status.

## 3. How the parts connect today vs. the target

| Connection | Today | Target (design) | Blocked by |
|---|---|---|---|
| Knowledge Layer → engine | Engine reads draft entries directly from YAML in dev and tests | Engine reads approved entries for anything released | KL licence; reviewers |
| Intake → question bank | None | Segments become draft questions through the editor | PF-5 editor (paused) |
| Intake → Knowledge Layer | Blocked by test | Promotion after licence + two approvals | KL licence |
| Question bank → engine | Placement suggestion only | Engine service "Analyse" on drafts, labelled | Engine service (design only) |
| Exam configuration → engine | None | Engine reads per-track rules and release flags | ADR-033 item 3 (not built) |
| Engine → student | None (graded by keys) | Per-capability, per-track release flags | All gates; owner |
| Attempts → analytics | Implemented | Same, plus calibrated difficulty | Real response data |
| Analytics → adaptive learning | None | Contracts only | EIE-06 gate; data; owner |
| Evaluation → admin engine page | Committed results, read-only | Plus review-round progress | Reviewers |
| Any part → model | None | AI gateway behind G-2 | G-2 |

## 4. Designed but not implemented

- Engine service `analyseQuestion(question, examConfig)` with caching and
  release flags (`ENGINE_INTEGRATION.md` §3).
- Engine reading exam configurations; per-track release flags.
- Release-verified verification policy and per-formula clearance
  (`VERIFICATION_ARCHITECTURE.md`).
- Question version history and version-bound approvals (paused).
- Admin: question editor, review queue, curriculum management, student
  management, platform settings; Knowledge Layer review UI.
- Student: onboarding, Home, Learn, Progress, full-length mocks, learning
  material, password recovery.
- Adaptive learning contracts; recommendations.
- AI gateway, tutor, retrieval/embeddings, workers, ads module.
- Hosted environment, backups, monitoring, load tests.
