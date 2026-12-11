# Progress

Status vocabulary: **Planned → In progress → Implemented → Tested →
Production ready.** Nothing is marked Implemented without code, or Tested
without passing tests.

Last updated: 2026-12-11 (JEE chapter-wise short notes in the student site, preview only, ADR-037 Proposed; 2026-12-09: PF-7 student website: Stages 0–7 implemented and tested locally on synthetic accounts, not pushed or merged, `docs/student-experience/IMPLEMENTATION_STATUS.md`; 2026-12-05: Platform track started: audit and design for the admin control centre and the student experience in `docs/architecture/PLATFORM_ARCHITECTURE.md`, ADR-033 and ADR-034 Proposed, milestones PF-0 to PF-9, blocked features listed; nothing built yet; Examination Source Registry: 159 official documents inventoried with SHA-256, 16 gaps and 9 discrepancies recorded, none in the Knowledge Layer, `docs/EXAM_SOURCE_REGISTRY.md`; reviewer infrastructure implemented and tested on synthetic data only, `docs/reviewers/INFRASTRUCTURE.md`; no reviewer appointed, no real item reviewed, no gate met; owner decision documents prepared, none accepted: `docs/decisions/` (licence and constants, 14 EIE-01 conventions, verification architecture for ADR-032), reviewer workload and statistics `docs/reviewers/WORKLOAD.md`, integration design `docs/architecture/ENGINE_INTEGRATION.md` (document only); Phase 1 engineering closed: closure report, owner decision document, reviewer kit and next-stage proposal in `docs/phase1/PHASE1_CLOSURE.md` and `docs/reviewers/`; no gate met, no ADR accepted; P1-M8 coverage and checkpoint implemented and tested, coverage partial, no gate met; P1-M7 EIE-02 integration implemented and tested, blind v4 blocked on reviewers; P1-M6 EIE-06 complexity profile implemented and tested, gate not measured; P1-M5 EIE-05 explanations implemented and tested, no human ratings; P1-M4 EIE-04 verifier implemented and tested, false-alarm gate not met; P1-M3 EIE-03 solver core and symbolic engine implemented and tested, gate not met, ADR-029 comparison done; P1-M2 EIE-01 implemented and tested, gate not met; Phase 0.5-B steps B-1 to B-4 implemented and tested; new Phase 1 M1–M3 and M5–M7, the knowledge infrastructure and the Claude Code environment are Tested locally; stabilisation review of PRs #6–#13 done; P1-M1 to P1-M8 merged)

## 2026-12-11 — Chapter-wise JEE short notes in the student site (preview)

Owner request 2026-12-11 ("EIE — Phase 1: Chapter-wise Short Notes
Integration"). **Tested locally** on synthetic accounts, not deployed.

- The Final Review Draft v2 PDFs were split by `scripts/build-study-notes.ts`
  into 73 chapter PDFs (Physics 24, Chemistry 28, Mathematics 21) plus one
  review appendix per subject, in `content/study-notes/jee/` with
  `manifest.json` (chapter-to-page mapping, sizes, SHA-256). Every source page
  is accounted for once (checked by the script and by a unit test). All 303
  output pages (73 chapter files and 3 appendices, each with the cover page)
  were rendered with poppler `pdftoppm` 24.02 at 100 dpi in colour next to
  the matching source pages: 0 of 303 bitmaps differed (one-off check in
  the build session, not part of CI; the E2E test only checks that every
  page draws). Originals unchanged. Later the same day, at the owner's
  request, the running page footer was cropped off the output pages
  (bottom 25 pt); the same comparison against the source pages minus that
  band again found 0 of 303 different. The AI-drafted / not-reviewed status
  stays on each file's cover page and on every notes page.
- Student flow: Home "Study by subject" → `/study` → `/study/{subject}`
  (Short Notes; Chapter-wise Quiz and Overall Quiz shown as Coming soon, not
  links) → `/study/{subject}/notes` (chapter list) →
  `/study/{subject}/notes/{chapter}` (pdf.js reader, zoom, download,
  previous/next, back to list).
- Access: signed-in, active, JEE Main/Advanced enrolment; preview flag
  `EIE_STUDY_NOTES_PREVIEW=1` in production builds. ADR-037 Proposed.
- Content status unchanged: AI-drafted, 0 of 2 human approvals; every page
  and PDF says so.
- Tests: 23 unit tests (manifest integrity, navigation, access, flag), 3 E2E
  tests on mobile and desktop (flow for all three subjects, every chapter
  file served intact and rendered, signed-out/NEET refusal).

## 2026-12-10 — JEE knowledge-base intake (jeebooks.in)

Owner request 2026-12-10: build a JEE knowledge base from the PDFs on
jeebooks.in. Inventory and rights review **done**: 68 posts, 0 with a
licence from the rights holder (44 commercial books, 14 coaching
materials, 3 personal notes, 2 author compilations, 2 NTA papers with
coaching solutions, 3 unknown). Nothing downloaded, extracted, indexed or
used for any model. Registry entry `cat-jeebooks-in`, metadata in
`content/intake/jeebooks/`, intake workflow in `content/intake/README.md`,
report in `docs/EXAM_SOURCE_REGISTRY.md` §7f. Extraction, syllabus mapping
and coverage gaps wait for cleared material.

Later on 2026-12-10 (owner: collection and archival only): the 63
jeebooks.in mirror copies were not downloaded; the one rights-holder copy
(Allen) no longer exists. Instead the official JEE collection was organised
in the project files (`jee-knowledge-base/JEE/`, 77 PDFs, 244.8 MB,
checksummed): JEE Advanced Papers 1 and 2 for every year 2007–2026 (18 new
registry entries for 2007–2015), JEE Main 2025/2026 papers, keys, syllabi
and bulletins. Nothing extracted.

## 2026-12-05 — platform track (admin control centre and student experience)

Owner message 2026-12-05: start building the actual website, audit first.

| Milestone | Status |
|---|---|
| PF-0 Audit, product architecture, database and permission design, engine integration plan, milestones, blocked features (`docs/architecture/PLATFORM_ARCHITECTURE.md`); ADR-033 (exam configuration) and ADR-034 (platform surfaces and permissions) | **Implemented** (document); ADR-033 accepted with conditions by the owner on 2026-12-05 (CBSE 8–10 in long-term scope, configuration only); ADR-034 Proposed |
| PF-1 Design system and app shells: colour tokens with WCAG AA contrast tests, system font, components (AppShell, SideNav, PageHeader, Panel, StatTile, Badge, EmptyState, ProgressBar, Icon), route groups `(public)` and `(student)`, `/admin` control centre with page-level permission guards, permission-filtered navigation and an Overview (two feature flags read from the database, a static note that no model gateway exists, module status, pending decisions); roles `support` and `analyst`, role → permission mapping in SQL and TypeScript, `my_access()`, `admin_audit_log()` (rows about people only for `roles.manage`) | **Tested** (2026-12-05; PR 33 merged as 8082914, CI green): 21 new pgTAP checks, 35 new unit test cases (contrast pairs, SQL/TS permission parity, navigation), 8 new E2E tests (mobile + desktop: signed-out redirect, student 404, owner overview, support scope); existing suites green; independent code review findings fixed |
| PF-2 Read-only admin pages: Overview figures (real and synthetic apart; real figures count students, never attempts; small cells hidden with complementary suppression), Examinations (syllabus versions, gaps, chapters, questions, marking schemes; read-only until ADR-033), Knowledge Layer coverage (store × status, per track), Engine (capability versions from code, provisional gates, no gate met, no development-set figures), Audit log (filter, keyset pages); `profiles.is_synthetic`; `admin_overview`, `admin_exam_tracks`, `admin_knowledge_coverage` | **Tested** (2026-12-05; PR 34 merged as 927641c, CI green): 24 new pgTAP checks, 3 integration tests, 2 unit tests, 1 new E2E test on mobile and desktop; independent review findings fixed |
| PF-3 Synthetic data and closed registration (the `is_synthetic` marker arrived early, in PF-2) | **In progress**: registration **closed** 2026-12-05 at the owner's request (Auth `enable_signup: false`, service-layer refusal, no sign-up form; unit test and E2E test of a direct anonymous sign-up, shipped with PR 34). Security review before real users written (`docs/security/REAL_USER_SECURITY_REVIEW.md`: blocking gaps include staff MFA, rate limits, service-role publishing, DPDP consent/erasure, backups). Synthetic demo seed next |
| ADR-033 Exam configuration management (accepted with the owner's conditions 2026-12-05): track status replaces `is_active` (none active; CBSE, JEE Main, NEET (UG) internal; JEE Advanced planned), versioned configurations with validation, immutability, audit, separate publish / put-into-use / status steps; `/admin/exams/[track]` editor; CBSE 8–12 configurable | **Tested locally** (2026-12-05), CI pending: 44 new pgTAP checks (incl. direct service-role writes), 3 integration tests, 1 new E2E test on mobile and desktop; curriculum tests and the evaluation scripts now read as a synthetic account or the local service role because visitors see no track. Independent security review: 2 blocking and 2 medium findings fixed. Not built: engine reading the configuration (ADR-033 item 3). Note: `eval:engine` reports 73 regressions against the committed baseline on this branch and identically on `main`, so it predates this change |
| PF-4 Manual material ingestion | **In progress**. First slice merged (PR 39, 2026-12-05): private `intake` bucket, uploads sent straight to Storage on a signed URL, then re-hashed and byte-sniffed on the server, duplicate detection that re-hashes the stored copy, provenance classes (verified third-party only with a written comparison against a named official document, recorded by someone other than the uploader), append-only classification history (CBSE requirement, NCERT material and IIT Foundation kept distinct), withdraw/reject, `/admin/library` pages; 28 pgTAP checks, 6 integration tests (real storage API), unit tests for type sniffing and filenames, 1 E2E test on mobile and desktop. Local stack and CI now start the Storage API (part of the accepted Supabase stack). Second slice: rights step against licences that permit storing, recorded extraction runs (no OCR in the app), fixed segments, exact duplicates, unreviewed segments excluded from use; 39 more pgTAP checks, 1 integration test, 1 E2E test. Second slice merged (PR 40). Third slice tested locally (2026-12-05), CI pending: two independent approvals of the exact version hash (uploader, extractor and listed owner accounts excluded; decisions insertable only by the signed-in reviewer; `reviewed` refused otherwise), mapping frozen once review starts, full segment text with paging; 31 more pgTAP checks. Next: list the owner's account in `private.owner_accounts` when it exists (until then the owner exclusion has nobody to exclude), near duplicates, chapter mapping review, moving extraction to a worker. Knowledge Layer promotion stays blocked |
| PF-5 Question management | **In progress**. First slice tested locally (2026-12-05), CI pending: read-only Question bank (`/admin/questions`: filters by state, origin, track and text, paging) and question view (options, key, verification, placements, explanations, review record without reviewer names, provenance). Visible to content staff only (reviewers, content admins, super admins), who can already read questions and keys under RLS; contributors are refused. 18 pgTAP checks, 1 integration test, 1 E2E test. Next: draft editor with versions, review queue bound to exact versions (closes the security review's "approvals not bound to hashes" gap) |
| PF-6 Curriculum management | **In progress**: read view of each track's syllabus versions and tree, Owner confirmation of a draft version (2026-12-10). No editing of syllabus content in the UI |
| PF-7 Student experience | **In progress**. 2026-12-09, at the owner's request (`docs/student-experience/FINAL_IMPLEMENTATION_PLAN.md`): Stages 0–7 of the student website **tested locally** on synthetic accounts, not pushed, merged or deployed (`docs/student-experience/IMPLEMENTATION_STATUS.md`): dev-only previews, provisional palette with light/dark contrast tests, shell with study-context switcher, timed test runner (palette states, autosave, offline queue, timer, submit), practice runner, result/summary/review, tests hub and instructions, onboarding, Home, Learn, Progress, Revise, History, Settings. No migration or dependency; bookmarks, reports and the weekly target are device-local until the Stage 6/7 migrations are approved. Unit tests 655 passed, integration tests 504 passed, E2E 51 passed on mobile and desktop (1 mobile-only test skipped on desktop); no automated axe scan (axe-core is not installed) |
| PF-8 Platform configuration | **In progress**: owner console Settings (feature flags, audited; access and security summary), 2026-12-10 |
| PF-9 Student management | **In progress**. 2026-12-10, owner console at `/owner` (ADR-036 Proposed) **tested locally**, draft PR only, not merged: role-based login (staff → `/owner`, students → student app), 404/403 guards, session-expiry notice, Students (search, audited record view, suspend/reactivate), Administrators (Owner grants/revokes staff roles; Owner role only via `npm run accounts:provision`), Curriculum (per-track syllabus tree, Owner confirmation of drafts), Content status, Settings. Migrations `20261210100000_owner_console.sql` and `20261210110000_suspension_enforcement.sql` (suspension now cuts off existing sessions at the database: restrictive RLS policy on every table + PostgREST pre-request check). Tests: 486 pgTAP checks (21 files), unit 683, integration 521 (1 skipped), E2E 62 passed (mobile + desktop, 4 project-specific skips) |

## 2026-12-02 — build-first directive and new Phase 1

On 2026-12-02 the owner switched EIE to iterative development (BUILD → TEST
→ EVALUATE → IMPROVE → SCALE) with new Phases 1–6 (mapping in
`DEVELOPMENT_ROADMAP.md`). EIE-Bench continues alongside and does not block
platform work.

| New Phase 1 milestone | Status |
|---|---|
| M1 Foundation: Next.js app, local Supabase, Google + email sign-in, profiles, roles, track enrolments, audit log, feature flags, RLS, app CI | **Tested** locally (2026-12-02): 31 pgTAP checks, 48 unit tests, 7 integration tests, 8 E2E tests (mobile + desktop), typecheck, lint, build. PR open, not merged. Google sign-in tested up to Supabase Auth; the round trip to Google needs the owner's OAuth client |
| M2 Curriculum: sources, shared subjects/chapters/topics, per-track syllabus versions, units and track maps, RLS, seed from the official-source syllabus maps, services, `/api/v1/curriculum/*`, `/curriculum` pages | **Tested** locally (2026-12-02): 54 pgTAP checks, 57 unit tests, 40 integration tests, 16 E2E tests (incl. M1 regression). Stacked PR on M1, not merged. CBSE 2026-27, JEE (Main) 2027 and NEET (UG) 2026 loaded as **draft** (not yet confirmed by the owner); JEE (Advanced) has no syllabus version (documents not collected). Concepts and the admin interface are not built yet |
| M3 Intelligence Engine core + question bank: expression evaluator, units, answer verification, reference solutions, syllabus classifier, difficulty, provider interface; question tables with RLS, ingestion service, `POST /api/v1/questions`, `POST /api/v1/engine/classify`, 36 synthetic fixtures | **Tested** locally (2026-12-02): 20 new pgTAP checks, 45 engine unit tests, 5 ingestion integration tests. Stacked PR on M2, not merged. 34 of 36 fixture keys verified by computation; 2 conceptual items unverified. Classifier chapter agreement on the fixtures is 83 of 93 mappings, measured on the same items used to build the concept lexicon, so it is not a held-out accuracy |
| M4 Storage buckets and policies; guardian consent (after the age-policy decision) | Planned |
| M5 Practice and timed exams: cited marking schemes, attempts, server-side grading, deadlines, review, `/practice` and `/attempts/[id]`, `/api/v1/attempts*` | **Tested** locally (2026-12-02): 24 new pgTAP checks, 3 unit and 4 integration tests (every fixture graded correct in all three tracks, agreeing with the engine), 6 new E2E tests (mobile + desktop), plus regression of M1–M3. Stacked PR on M3, not merged. JEE Main and NEET exams use +4/−1/0 from their bulletins; CBSE has practice only (no Sample Question Papers yet); JEE Advanced has no questions |
| M6 Analytics and weakness detection: sessions, first-attempt evidence, difficulty-adjusted ability, approved chapter minimums, confirmed vs preliminary lists, evidence-based empty state, dashboard panel, `/api/v1/analytics/tracks/:track` | **Tested** locally (2026-12-02): 9 engine unit tests including the §8.6 synthetic-student validation, 2 integration tests, dashboard E2E. Stacked PR on M5, not merged. Several thresholds are provisional (ADR-024); recall at High confidence misses the §8.6 target at 2× minimum evidence |
| M7 Evaluation of the first complete implementation: verifier on held-out cases, key mutation test, classifier held-out set, hallucination guard, parser fuzz, §8.6 rerun, timings; fix: model answers must carry their unit (`requireUnit`); MCQ consistency check | **Tested** locally (2026-12-02): full suite green (118 unit, 112 integration, 98 pgTAP, 22 E2E). Report: `docs/EVALUATION_REPORT.md`. Classifier held-out top-1 is 52–68 %, well below its tuned 87–92 %; not accuracy claims on real exam questions. Stacked PR on M6, not merged |

| Claude Code engineering environment (owner request 2026-12-02, part B): 15 skills, 12 subagents, guardrail hooks, `check:quick`/`check:full`, data validation, local DB lifecycle, eval environment and regression comparison, guardrails CI (ADR-025, `docs/CLAUDE_CODE.md`) | **Tested** locally (2026-12-02): 8 guardrail/hook tests, config validation, `check:quick` and `check:full` (see the PR for the run). Own PR, stacked on M7, not merged |
| Knowledge infrastructure (owner request 2026-12-02, part A): source registry, tiers, per-use licences, rights gates in the database, PDF/OCR/formula/structure extraction, chapter and question-type classification, policy-filtered exports, publisher licensing research | **Tested** locally (2026-12-02) on **synthetic material only**: 36 new pgTAP checks, 87 unit tests (incl. real Poppler text extraction and Tesseract OCR of a scanned synthetic page), 3 integration tests. Stacked PR on M7, not merged. No third-party content ingested; every registered third-party source permits nothing until the owner records rights decisions (`CONTENT_ACQUISITION.md` §3). Extraction accuracy on real books not measured. Follow-up (owner, 2026-12-02): AI uses split into internal processing, retrieval, third-party model inference (`third_party_ai_processing`), evaluation and training, with hosted-model use needing the inference grant and AI grants needing a cited decision (DB constraint + registry check); OpenStax recorded title by title (8 titles); `AI_DATA_GOVERNANCE.md` added (PROPOSED). Re-tested: 141 pgTAP (43 in file 07), 101 content unit+integration tests, full suite 216 unit |
| Stabilisation of PRs #6–#13 (owner request 2026-12-02): independent review, licensing-bypass fixes, exam integrity, security fixes, guardrail hardening, blind classifier v2, extraction/OCR measurement, student-journey E2E | **Tested** locally (2026-12-02): 172 pgTAP checks (11 files), 230 unit tests, 219 integration-mode tests, 26 E2E (mobile + desktop), 11 guardrail tests. Report: `docs/EVALUATION_REPORT.md` §6 and the stabilisation report. Not merged |

Not connected (needs the owner's approval): the hosted Supabase project,
Vercel, the Google OAuth client.

## Phase status

| Phase | Status |
|---|---|
| P0 Discovery & architecture | **Complete** (2026-11-29) — owner's final review approved; PR #1 merged with the owner's explicit authorisation (merge commit `33aeaf6`). Documentation only. ADR-001, 002, 003, 004, 012 and 013 accepted 2026-11-29; all other ADRs Proposed |
| P0.5 AI feasibility & evaluation validation | **0.5-A Tested** (2026-12-01): evaluation harness in `eval/`, synthetic items and mock providers only, ₹0; PR #4 merged 2026-12-01 with the owner's approval (merge commit `1401f19`). **0.5-B approved in stages (2026-12-01); steps B-1 to B-4 Implemented and tested** (2026-12-02, PR open, awaiting the owner's review; not merged): schema v2, draft syllabus maps for CBSE, JEE (Main) and NEET, the pilot blueprint for JEE (Main) and NEET, the `bench` tools, private-store templates, docs. Calibration items, authoring, review and the dry run not started. 0.5-C to 0.5-E Proposed, not approved, not started |
| P1 Dev environment & infrastructure | Planned |
| P2 Supabase & DB foundation | Planned |
| P3 Curriculum & knowledge | Planned |
| P4 Question bank & content | Planned |
| P5 Model evaluation | Planned |
| P6 RAG & intelligence | Planned |
| P7 AI tutor | Planned |
| P8 Exam engine | Planned |
| P9 Analytics & recommendations | Planned |
| P10 Frontend & experience | Planned |
| P11 Admin dashboard | Planned |
| P12 Security, performance, QA | Planned |
| P13 Deployment & beta | Planned |

## Completed

- 2026-11-27 — Repository inspected: one commit containing a one-line
  README and GitHub's default Python `.gitignore`. No application code,
  tests, CI, or configuration existed.
- 2026-11-27 — Phase 0 documentation written (CLAUDE.md + 9 docs).
- 2026-11-27 — Owner reviewed `PRODUCT_SPECIFICATION.md` and asked for
  seven areas to be strengthened. Done in the same PR: evaluation framework
  and EIE-Bench (`AI_ARCHITECTURE.md` §3), content pipeline and human
  review system (new `CONTENT_PIPELINE.md`), weakness framework
  (`AI_ARCHITECTURE.md` §8), load-testing strategy (`TESTING.md` §5),
  advertising contexts (`PRODUCT_SPECIFICATION.md` §4.8), cost assumptions
  with estimate/verified labels (`DEVELOPMENT_ROADMAP.md` §3), schema,
  security and ADR updates (ADR-014 to ADR-017).
- 2026-11-27 — Owner decisions on the seven additions applied: benchmark
  approved with per-track/subject/difficulty/type reporting and the 0.5 %
  figure reframed as a target with sample size and confidence; initial
  content strategy recorded (no assumption that NCERT or third-party
  material is reusable); reviewer staffing removed as an engineering
  dependency; dashboard weakest-subject/chapters rule and informative
  empty state (chapter evidence threshold approved; subject and concept
  thresholds still open at that point); critical load-test criteria; revised ad placement policy;
  ₹37 / ₹41 retained as provisional, unverified assumptions.
- 2026-11-28 — Owner decisions on the Phase 0 decision report applied:
  evidence-level wording (only the chapter threshold approved); session
  definition approved and recorded with separate answer-submission and
  server-received times; 2-calendar-day span left open; CBSE class scope
  left open; benchmark size corrected to ~860 in the roadmap; grace window
  and performance targets labelled proposed; ADR acceptance only by
  individual number (no ADR accepted yet); preliminary "lowest so far"
  chapters approved; ADR-008 expanded (not approved); ADR-015 principle
  approved and implementation boundaries documented; all interpreted or
  added items labelled APPROVED, PROPOSED or OPEN.
- 2026-11-29 — Owner's final Phase 0 decisions applied: ADR-001, ADR-002,
  ADR-003, ADR-004, ADR-012 and ADR-013 **accepted** individually by
  number; ADR-017 NOT approved (full explanation requested); no other ADR
  accepted. `study_sessions` architectural direction approved (schema
  PROPOSED, finalised before Phase 8); five-answer preliminary minimum
  kept OPEN (before Phase 9); preliminary results kept separate from
  confirmed weaknesses and never automatically driving recommendations
  (approved); the three evaluation configurations kept PROPOSED; removal
  of "closest to qualifying" approved. `exam_attempts.mode` added to the
  column list to match the existing practice design. Every open decision
  given a resolution phase (below). Documentation rechecked for
  contradictions.
- 2026-11-29 — Corrections after the owner's diff review: the
  recommendations-module wording in `SYSTEM_ARCHITECTURE.md` rewritten so
  it states the approved rule positively (confirmed results only); the
  remaining statements that presented Python as decided are labelled as
  ADR-008 proposals; a preliminary-result test rule added to `TESTING.md`;
  attempt, response and session handling documented in
  `DATABASE_SCHEMA.md` §6.1 with its open Phase 8 details.
- 2026-11-29 — Owner approved the corrections. At the owner's instruction
  the approval date of preliminary "lowest so far" chapters is recorded as
  2026-11-29 in `AI_ARCHITECTURE.md` §8.5; the same date is applied where
  the other documents state it (`DECISIONS.md` ADR-010 owner status,
  `PRODUCT_SPECIFICATION.md` §4.2, §4.7 and §7 Q10). The 2026-11-28 entry
  above records when the documents were first changed. The open-decisions
  register now names the `exam_attempts.mode` column itself as PROPOSED
  (no owner decision yet).
- 2026-11-29 — **Phase 0 closed.** Final checks passed: exactly six ADRs
  Accepted (001, 002, 003, 004, 012, 013); ADR-017 and every other ADR
  Proposed; every open decision has a resolution phase; the repository
  holds documentation only (no application code, dependencies, database
  tables or Supabase connection). PR #1 merged into `main` with the
  owner's explicit authorisation; merge commit
  `33aeaf6c29614193fd323e383c427bff2659bb15`. Phase 0.5 and Phase 1 not
  started.
- 2026-11-29 — PR #2 (Phase 0 status update) merged with the owner's
  explicit authorisation; merge commit `e7af851`. Owner decision recorded:
  the `exam_attempts.mode` column stays documented in `DATABASE_SCHEMA.md`
  as PROPOSED; its final schema, constraints and implementation are not
  approved and are resolved in Phase 8.
- 2026-12-01 — PR #3 (records the `exam_attempts.mode` owner decision as
  PROPOSED) merged with the owner's explicit authorisation; merge commit
  `747977d8d960af9500202c24a585b46361aa319e`.
- 2026-12-01 — Owner approved revision 2 of the Phase 0.5 plan **for
  milestone 0.5-A only** (decisions A0 to A3): Python 3.12 for `eval/` only
  (ADR-008 accepted for `eval/` only; `workers/` and every other component
  still NOT APPROVED); the free dependency list, installed in `eval/` only;
  `eval/` inside this repository; GitHub Actions CI for the evaluation tests
  only, on standard GitHub-hosted Ubuntu runners. Limits: ₹0, synthetic data
  and mock providers only, no external API calls, no Supabase or Vercel, no
  changes to `src/` or application configuration. 0.5-B to 0.5-E need
  separate approval.
- 2026-12-01 — **Phase 0.5-A implemented and tested** (separate PR, not
  merged; awaiting the owner's review and explicit merge approval). The
  `eval/` harness: provider interface, mock and replay providers,
  reproducible and resumable runs, cost tracking with a spend cap, item and
  result schemas, automatic scoring with per-track synthetic marking
  schemes, verifier v0, statistics, per-track reports and a command line.
  Tests run with the network blocked; coverage of `eval/eie_eval` is above
  the 90 % minimum. Docs in `docs/eval/`; ADR-018 added as Proposed;
  `.github/workflows/eval.yml` runs only for `eval/` changes. Nothing was
  spent.
- 2026-12-01 — Owner reviewed the 0.5-A completion report and approved
  merging PR #4, on condition that the ADR-013 wording is clarified (done:
  a dated clarification under ADR-013, with the accepted decision
  unchanged), that the PR has no changes outside the reported scope, and
  that all tests and CI checks are kept. Next: a detailed Phase 0.5-B
  execution plan for the owner's approval; no 0.5-B implementation before
  that approval.
- 2026-12-01 — PR #4 (Phase 0.5-A) merged with the owner's approval; merge
  commit `1401f195cfd2e5dd978710cd1a0e197eb42ce020`.
- 2026-12-01 — Owner approved Phase 0.5-B **in stages**, with decisions B1
  to B12: English only (B1); CBSE Classes 11 and 12 (B2); original questions
  only (B3); real items, answers, solutions and rights records only in a
  separate private repository under the owner's control (B4); staged
  authoring: 8 calibration items first, measured workload, then approval
  before the 160 (B5); set A only (B6); calibration items in `train`, never
  scored (B7); text only (B8); latest official documents with the exam cycle
  recorded (B9); synthetic items for the dry run (B10); CBSE descriptive
  items capped at 10 of 40 (B11); two blind reviewers and an adjudicator for
  EIE-Bench only (B12). 168 items in total (160 scored plus 8 calibration).
  Steps B-1 to B-4 first; no main authoring, reviewer recruitment,
  independent review or 0.5-C work.
- 2026-12-02 — **Phase 0.5-B steps B-1 to B-4 implemented and tested**
  (separate PR, not merged; awaiting the owner's review). Item schema v2;
  syllabus maps for CBSE 2026-27, JEE (Main) 2027 and NEET (UG) 2026 drafted
  from the official documents the owner supplied (status draft until the
  owner confirms them; CBSE question types wait for the sample papers; no
  JEE (Advanced) documents yet); the pilot blueprint spec and its draw for
  JEE (Main) and NEET, and a full-set proposal; the `bench` command group;
  private-store templates; docs in `docs/eval/`; ADR-019 added as Proposed.
  No new dependency, no model call, no network, nothing in `src/`, ₹0.
- 2026-11-27 — `.gitignore` replaced with a Node/Next.js version (keeps
  Python entries for future `eval/` and `workers/`).

## Not done (by design in Phase 0)

- No frontend, no database tables, no Supabase connection, no model calls,
  downloads or training, no paid services.

## Open decisions register (each with its resolution phase)

Nothing below is approved. "Resolve before" is the latest point at which
the owner's decision is needed; the item does not block earlier phases.

| Item | Status | Resolve before | Where |
|---|---|---|---|
| ADR-017 cost verification status | Proposed, NOT APPROVED | Phase 1 (before any account-linking or spend request) | `DECISIONS.md` |
| CBSE classes in scope (Q2) | OPEN for the product (EIE-Bench v1 uses Classes 11 and 12, decision B2) | Phase 2 | Spec §7 |
| Age policy and guardian consent (Q5); "unknown age treated as under 18" mechanism | OPEN / PROPOSED | Phase 2 (legal confirmation before Phase 13) | Spec §4.8, §7 |
| Phone OTP (Q6) | OPEN | Phase 2 | Spec §7 |
| Audit-log hash chain | PROPOSED | Phase 2 (`audit_log` is created then) | `CONTENT_PIPELINE.md` §4.6 |
| ADR-009, ADR-015 | Proposed | Phase 3 | `DECISIONS.md` |
| Content-review rules other than the two approvals for AI items (blind solve, senior reviewer, non-AI approval counts, edit rule, reviewer quality) | PROPOSED | Phase 4 | `CONTENT_PIPELINE.md` §4.3–4.7 |
| ADR-007, ADR-014, ADR-018 | Proposed | Phase 5 | `DECISIONS.md` |
| ADR-008 for `workers/` (accepted for `eval/` only, 2026-12-01) | Proposed, NOT APPROVED | Phase 6 | `DECISIONS.md` |
| Phase 0.5-B later stages: confirm the syllabus maps and the pilot blueprint, then the 8 calibration items, the measured workload report, and approval before the 160 items | Awaiting the owner | Before calibration items | `docs/eval/BLUEPRINT.md`, `docs/eval/SYLLABUS_MAPS.md` |
| ADR-019 (EIE-Bench v1 structure) | Proposed | Phase 5 | `DECISIONS.md` |
| Near-duplicate threshold (0.8) | PROPOSED | After the calibration items | `docs/eval/SPLITS_AND_CONTAMINATION.md` |
| Phase 0.5 milestones 0.5-C, 0.5-D, 0.5-E | Proposed, NOT APPROVED | Each at its own checkpoint (0.5-C before any paid API call) | `DEVELOPMENT_ROADMAP.md` P0.5 |
| Evaluation thresholds (Q9), α ≥ 0.70, ship rule and sample-size bullets, small-sample rule, the three evaluation configurations | OPEN / PROPOSED | Phase 5 | `AI_ARCHITECTURE.md` §3 |
| ADR-005, ADR-006, ADR-016 | Proposed | Phase 8 | `DECISIONS.md` |
| `study_sessions` exact schema, per-track sessions, late offline answers, implausible timestamps, where a practice attempt records its track, exam answers delivered after deadline plus grace, practice answers inside an exam window | PROPOSED / OPEN (direction APPROVED) | Phase 8 | `DATABASE_SCHEMA.md` §6.1 |
| `exam_attempts.mode` column (owner, 2026-11-29: keep the proposed design documented; final schema, constraints and implementation not approved) and the constraints for `mode='practice'` attempts | PROPOSED | Phase 8 | `DATABASE_SCHEMA.md` §6 |
| Grace window (30 s); supporting load criteria, ramp, 30 s recovery figure | PROPOSED | Phase 8 | `SYSTEM_ARCHITECTURE.md` §3.2, `TESTING.md` §5 |
| Timestamp-validation method | OPEN | Phase 8/9 | `AI_ARCHITECTURE.md` §8.1 |
| ADR-010 | Proposed | Phase 9 | `DECISIONS.md` |
| Concept and subject thresholds, trend rules, confidence cut-offs, 30-day recency, 2-calendar-day span (Q10) | PROPOSED / OPEN | Phase 9 | `AI_ARCHITECTURE.md` §8.4–8.5 |
| Five-answer preliminary minimum and its safeguards; Low-confidence "lowest so far" wording | OPEN / PROPOSED | Phase 9 | `AI_ARCHITECTURE.md` §8.5 |
| Language (Q3; EIE-Bench v1 is English only, decision B1), monetisation mix (Q4) | OPEN | Phase 10 | Spec §7 |
| ADR-011; ad slot rules, caps, blocked categories, switches defaulting to off, contextual-only mechanism; pre-test placement and results-page ads (Q7) | Proposed / OPEN | Phase 11 (ads configuration), and before any ad goes live | Spec §4.8 |
| p95 performance targets | PROPOSED | Phase 12 (first measured in Phase 8) | Spec §5 |
| Load-test environment and staging spend (Q11) | OPEN | Phase 12 | Spec §7 |
| Legal review (Q12), retention periods | OPEN / PROPOSED | Phase 13 (public launch); past-paper rights before each paper is published | Spec §7, `SECURITY.md` §7 |

Reviewer recruitment (spec §7 Q8) is handled by the owner and is not an
engineering decision; reviewers are needed before content is published
(Phase 4) and before EIE-Bench is complete (Phase 5). Phase 1 also needs
the owner's approval to connect Vercel; Phase 2 needs approval to connect
the existing Supabase project.

## 2026-12-03 — Classifier improvement steps 1–5 (owner-approved)

Classifier v3 is **Implemented**, tests pass locally (`964540d` on
`claude/project-thread-4yro22-m9`, stacked on the stabilisation PR, not
merged): lexicon removed, concept library and 209 chapter cards, quantity /
unit / formula features, subject stage, not-taught abstention; 12 new unit
tests for the classifier and 5 for the placement gate. A fresh blind set v3 (146 items) was written independently. One blind
run: chapter top-1 66–71 % (was 45–58 %), precision when confident
78–88 % (was 66–73 %); targets not met (EVALUATION_REPORT §8). ADR-027 and
ADR-028 (local embedding model, prepared only, nothing installed) are
Proposed.

Release gate (owner decision, 2026-12-03): the classifier is a suggestion
system until it meets the approved targets on a human-reviewed blind set.
`CLASSIFIER_RELEASE_GATE.met = false`; ingestion with `auto` now returns a
suggested topic and stores nothing, and the classify API marks results
`advisory: true`. Implemented; check:quick and integration 232/232 pass
locally, CI on the head commit before merge. Not re-measured: the content
pipeline's chapter suggestions (old BM25 `suggestChapter`), which also lost
the lexicon expansion; they remain suggestions only.

## 2026-12-03 — Phase 0 closed; Phase 1 decisions recorded

- PR #14 (foundation and stabilisation, containing #6–#13) **merged** into
  main as `0903a23` with the owner's approval, after re-checking ancestry,
  migrations and CI on the exact merge result. #7–#13 closed as included.
- PR #5 updated with main merged in (conflicts resolved); awaiting CI and a
  separate approval. PR #15 retargeted to main; classifier made
  suggestion-only until its release gate is met.
- Owner decisions (architecture, order, provisional release gates,
  independent human review, Knowledge Layer scope; symbolic algebra not yet
  approved; ADR-028 deferred) recorded in `docs/PHASE1_APPROVAL.md`,
  ADR-029 (comparison with a measured spike in `docs/research/cas-comparison/`)
  and ADR-030. **No Phase 1 implementation has started.**

## 2026-12-04 — Phase 1 engineering closed

- All eight Phase 1 milestones merged (P1-M8 as `9e9189d`). Engineering
  is complete; educational validation is not. **No release gate is met.**
- Closure package (owner request 2026-12-04):
  `docs/phase1/PHASE1_CLOSURE.md` (closure report, five decisions for the
  owner, next-stage proposal) and `docs/reviewers/` (reviewer requirements,
  appointment, workflow, adjudication, workload, blind instructions,
  agreement template). Documents only.
- Decisions presented, none accepted: ADR-029, the Knowledge Layer licence
  (six discrepancies between the owner's stated approval and the registry or code;
  registry unchanged), EIE-01 conventions, G-2, ADR-032.
- Proposed next stage, "Stage E — Evidence and integration": reviewer
  tooling, internal engine integration behind release flags, a
  track-configuration model (Proposed ADR first), targeted coverage.
- Tests on `main` at `9e9189d`: 438 unit tests passed, 28 skipped
  (integration tests needing the local database). `check:full` not run;
  integration last run in P1-M2 (307/307), E2E last run on 2026-12-02.

## 2026-12-05 — JEE Main January 2026 and NEET paper provenance (owner request)

Owner message 2026-12-05, point 6: keep searching public material for the
JEE Main January 2026 and NEET paper gaps and report provenance; official
documents stay the reference. Status: **Implemented** (registry entries and
report; inventory only, nothing in the Knowledge Layer).

- NTA never published the January 2026 papers (shown to candidates behind
  login). Registered NTA's Session 1 final key for all 10 January shifts,
  its option-ID form, the Session 2 final key and the provisional-key
  display notice. The Session 2 key matches the April papers by question ID.
- Public January copies are memory-based (Aakash, Matrix) or a candidate's
  response sheet with personal data (Collegedunia, hashed only, never
  stored). Aakash NEET "Questions & Answers" booklets hashed by code; code
  60 stored; unverified (no official paper to compare text with).
- Rule written into `docs/EXAM_SOURCE_REGISTRY.md` §7e: coaching keys never
  override official keys without a documented investigation.
- Registry: 174 documents, 16 third-party copies, 18 catalogue entries,
  17 gaps. `content-check` passes.

## 2026-12-05 — Coaching-institute sources and four source classes (owner request)

**Implemented and tested** (inventory only; nothing in the Knowledge Layer;
no content approved; no ADR or licence changed).

- Four source classes in `content/registry/exam_sources.yaml`, enforced by
  `src/server/content/examSources.ts`: official, verified third-party,
  unverified third-party, owner-supplied awaiting review. New lists
  `third_party_catalogue` (15 sources surveyed) and `owner_supplied` (the
  7 educational uploads of 2026-12-01). "Verified" requires a recorded
  item-by-item comparison with an official file, every item agreeing, and
  a stated scope; solutions and explanations are never covered. A gated
  source (form, OTP login, paywall) can have no stored copies.
- **Correction:** the official JEE (Advanced) 2026 papers (English, Hindi)
  and provisional keys are still served at unlinked URLs; now registered.
  Final keys not found.
- Coaching keys against official keys: Sri Chaitanya JEE Adv 2026 48/48
  and 52/54; Aakash NEET re-exam code 60 176/180 (vs NTA final key);
  Aakash NEET 3 May code 13 178/180. ALLEN, PW, Narayana and Resonance
  (JEE Adv) keep their material behind phone/OTP forms; not retrieved.
- Class VIII pages: Extramarks matches NCERT; Vedantu partly; PW outdated.
- Report: `docs/EXAM_SOURCE_REGISTRY.md` §7d (survey) and §8
  (missing-material report). 18 registry tests.

## 2026-12-05 — Archived JEE (Advanced) 2026 brochure and Class VIII check (owner permission)

**Implemented and tested** (inventory only; nothing in the Knowledge Layer).

- New `archived_official:` list in `content/registry/exam_sources.yaml`
  with its own schema and checks (archive digest must match, original host
  must be the authority's, URL must no longer be live, capture complete).
  Three versions of the IIT Roorkee 2026 brochure and the 2025 syllabus.
- **Correction:** the official 2026 syllabus and AAT syllabus are still
  served by jeeadv.ac.in at unlinked URLs (now in `documents`); the
  2026-12-04 statement that no official syllabus was online was wrong.
- All third-party copies match the official syllabus in all three
  subjects; 2025 and 2026 differ only in spelling.
- Class VIII: CBSE sets no Mathematics or Science syllabus; NCERT textbook
  front matter registered (`ncert.nic.in` added as an authority host);
  Delhi DoE and AEES chapter lists match NCERT but remain institutional.
- Report: `docs/EXAM_SOURCE_REGISTRY.md` §7b-§7c. 14 registry tests.

## 2026-12-04 — Third-party copies of missing syllabi (owner request)

**Implemented and tested** (inventory only; nothing official, nothing in the
Knowledge Layer).

- Owner asked for the missing syllabi from other public sites. New
  `unverified_copies:` list in `content/registry/exam_sources.yaml` (9
  entries) with its own schema and checks in
  `src/server/content/examSources.ts` (2 new tests, 13 in total).
- JEE (Advanced) 2026: a re-uploaded copy of the withdrawn IIT Roorkee
  brochure and a CollegeDekho extract of its syllabus agree word for word
  (Physics, Chemistry, Mathematics). A Collegedunia "2026 syllabus" is a
  pre-release prediction and is marked unreliable. No 2027 syllabus exists.
- CBSE Class VIII 2026-27: Delhi Directorate of Education and Atomic Energy
  Education Society schemes agree on the NCERT chapter lists.
- No Reddit source found; the Wayback Machine was not used (needs the
  owner to name it). Report: `docs/EXAM_SOURCE_REGISTRY.md` §7a.

## 2026-12-04 — Examination Source Registry (owner-authorised research)

The owner authorised browser research and download of publicly accessible
official exam documents so they stop depending on manual uploads. Status:
**Implemented and tested** (inventory and its checks; no content approved).

- `content/registry/exam_sources.yaml`: 159 document records for CBSE,
  JEE (Main), JEE (Advanced), NEET (UG), NIFT and the Olympiads, 155 hashed
  (SHA-256, bytes, Last-Modified, PDF dates) from official hosts on
  2026-12-04; 16 gaps; 9 discrepancies (8 open), none resolved silently.
- Schema and rules `src/server/content/examSources.ts`, run by
  `npm run content:check`; 11 unit tests. The schema forces
  `knowledge_layer: excluded`, has no licence status that grants use, and
  rejects `official: true` for non-authority hosts.
- 94 copies are in the project files quarantine (`exam-sources/quarantine/`),
  outside the repository; all 94 re-hashed after transfer and match. Three
  hashed files could not be saved to disk (no copy held). CBSE board-paper
  archives (about 1.6 GB) were hashed in place, not copied.
- Main findings: no official JEE (Advanced) syllabus of any year is online
  (2027 "coming soon", 2026 brochure removed); NEET (UG) 2026 was re-held on
  21 June 2026 after the 3 May exam was cancelled; NTA's site policy requires
  prior permission to reproduce its material **[LEGAL REVIEW]**; seven owner
  uploads of 2026-12-01 match today's official files byte for byte.
- No ADR, Knowledge Layer licence, licence classification or validation
  policy changed.

## 2026-12-03 — Merge sequence done; P1-M1 Knowledge Layer implemented

- Merged under the standing authorization, each through
  `scripts/dev/merge-pr.mjs` after its conditions passed on the exact head:
  #15 → `35aecfa`, #16 → `5975349`, #5 → `071dc08`. Main CI green after
  #15 and #16; #5 touches only `eval/`, `docs/` and Markdown, so only the
  guardrails and eval workflows apply to it.
- P1-M1 (contracts and knowledge schemas) **Implemented, tested**: QR and
  SolutionGraph contract with invariants; Knowledge Layer schemas, loader,
  checker, generated seed and migration with RLS; 84 draft pilot entries.
  51 unit tests for the new code and 197/197 pgTAP (25 new) pass locally;
  an independent review's two high-severity findings (verdict rule, review
  binding) were fixed before merge. Report:
  `docs/phase1/P1-M1_REPORT.md`. Every entry is a draft; nothing is
  displayable until the owner decides the engineering-knowledge licence and
  two reviewers accept an entry.
- P1-M8 (coverage and checkpoint) **Implemented, tested** (2026-12-04):
  19 new draft formulas (35 in total) and 12 new draft biology fact cards
  (17); solver `eie-03/7` (locality pruning, Planck and Avogadro
  constants). Development data only: solver 30/33 and 20/24 agree with the
  key, 0 wrong, 1 answer where an abstention was expected. Verifier
  `eie-04/10` never verifies a graph that uses a new formula (ADR-032):
  seven independent reviews each found new wrong answers it had verified,
  so the new formulas wait for a human-reviewed held-out evaluation. Verified
  graphs on the development sets stay at the 69 verified before this PR, 0
  false alarms, 0 of 1185 planted errors verified. The new words are plain
  only in graphs using a new formula, so older formulas see the same
  vocabulary and quantity kinds as before (checked on 2,940 stems against `main`). 75 review stems are regression probes. Coverage partial. No gate met: no appointed
  reviewers. Report: `docs/phase1/P1-M8_REPORT.md`.
- P1-M7 (EIE-02 integration) **Implemented, tested** (2026-12-04):
  classifier `eie-02/4` adds evidence from verified solutions, topic tags
  (Knowledge Layer sub-concepts under the chosen chapter's concepts) and
  prerequisites from the concept graph. On development data: no change on
  the fixtures and the M7 set; numerical dev set chapter top-1 rises in all
  three tracks (same author, not evidence). Blind set v4 blocked: no
  appointed reviewers. Embeddings not proposed. Report:
  `docs/phase1/P1-M7_REPORT.md`.
- P1-M6 (EIE-06 complexity profile) **Implemented, tested** (2026-12-03):
  profile `eie-06/2` (steps, formulas, concepts, algebraic depth, unit
  conversions, provisional score) and the expert-ranking evaluation
  (Bradley–Terry, Spearman, bootstrap). Gate not measured: no appointed
  reviewers. All 72 profiled dev items are single-formula. Report:
  `docs/phase1/P1-M6_REPORT.md`; design `docs/phase1/EIE-06_RANKING_DESIGN.md`.
- P1-M5 (EIE-05 explanations) **Implemented, tested** (2026-12-03):
  deterministic composer `eie-05/1` from verified graphs (no model, G-2
  pending) and a separate faithfulness checker. On dev sets 69/69
  faithful, 2588/2588 planted errors caught (same author, not
  evidence). Gate not met: no human ratings. Report:
  `docs/phase1/P1-M5_REPORT.md`.
- P1-M4 (EIE-04 verifier) **Implemented, tested** (2026-12-03): verifier
  `eie-04/9` (own evaluator and root scan, six checks) and a 17-kind
  mutation harness.
  - Held-out v1 on `eie-04/1`: 3 of 34 correct graphs refuted (8.8 %).
  - An independent review then found 7 wrong graphs that `eie-04/1`
    verified; all are fixed in `eie-04/2`.
  - New held-out v2 on `eie-04/2`: 44 of 48 correct graphs verified, **1
    refuted (2.1 %, gate ≤ 2 % not met)**, all 755 mutants caught.
  - The solver `eie-03/4` on v2: 48/69 correct, 0 wrong.
  - A second review found a natural pipeline error that was verified (an
    angle "with the vertical"), plus particle constants and velocity order.
  - All fixed in solver `eie-03/5` and verifier `eie-04/3`; neither is
    held-out measured.
  - A third, fresh review found 11 natural wrong answers verified (two
    phases, special points, inclines, heights, combined parts, gravity).
    Solver `eie-03/6` abstains on that wording; verifier `eie-04/4` keeps
    it unverified. Not held-out measured.
  - A fourth fresh review found 42 more (average or relative motion,
    atoms or ions, diameter as radius, quadratic roots, …) and 11 false
    alarms on answers asked in other units. Verifier `eie-04/5` replaces the
    keyword scope check with a closed vocabulary and compares answers in
    SI. The solver still makes these errors; they stay unverified.
  - A fifth fresh review found 25 more under the closed vocabulary (en
    dash minus, non-ASCII text, chemistry wording, a second object);
    `eie-04/6` closes them. Each fresh round has found more.
  - A sixth found 24 more in plain words (initial vs final, launch-speed
    components, CO vs CO2) and 9 false alarms; `eie-04/7` to `eie-04/9` close them.
    EIE-04 is an engineering component: "verified" is not evidence of a
    correct reading, and never enough on its own to show an answer.
  - Report: `docs/phase1/P1-M4_REPORT.md`.
- P1-M3 (EIE-03 solver core) **Implemented, tested** (2026-12-03): in-house
  symbolic engine `eie-cas/1`; 215-problem ADR-029 comparison (in-house 188
  correct, 0 wrong; nerdamer-prime 195 correct, 7 wrong; nerdamer-prime
  behind EIE checks 0 wrong); plan-search solver over the 16-formula
  pilot library, revised twice after independent reviews found wrong answers
  on wording outside the first held-out set (now `eie-03/4` / `eie-cas/3`,
  not held-out measured). Held-out v2 on `eie-03/2` (60 agent-written items,
  run once at `d240437`): 25 of 44
  answerable agree with the key, 3 answers do not, 17 abstained, 0 answers
  shown as correct. Gate (≤ 1 % wrong) not met; needs EIE-04 and
  human-reviewed sets.
  ADR-029 awaits the owner. Report: `docs/phase1/P1-M3_REPORT.md`.
- P1-M2 (EIE-01 deterministic understanding) **Implemented, tested**:
  format, quantity and target parser; annotation convention; 80-item dev
  set; 160-item blind set written by an independent agent and run once
  (aggregates only). Blind v1: format 92.5 % (JEE Advanced 70 %), quantity
  F1 94.4 %, both below the provisional gate, which stays unmet and needs a
  human-reviewed blind set in any case. Report: `docs/phase1/P1-M2_REPORT.md`.
  Follow-up (parser `eie-01/3`, 120-item dev set, new independent blind v2):
  format 99.4 % (JEE Advanced 100 %), quantity F1 90.9 % (JEE Advanced
  precision 68 %, likely a convention disagreement on numbers inside
  mathematical objects, left for the human reviewers); after review the
  parser is `eie-01/4`, not blind-measured. Gate not met.

## Next actions

1. Owner recruits independent reviewers (docs/PHASE1_APPROVAL.md §4) when
   ready; release gates cannot be claimed without them.
2. ADR-029: library adoption decided by the P1-M3 comparison.
3. P1-M3 to P1-M8 under the standing authorization. EIE-01 quantity rules
   wait for the reviewers' ruling on the convention questions (P1-M2 report). Owner decision pending: the
   `eie-engineering-knowledge` licence (P1-M1 report, Rights).
4. Phase 0.5-B (PR #5 tooling): the owner confirms or corrects the syllabus
   maps, supplies the CBSE 2026-27 sample question papers and marking
   schemes and the JEE (Advanced) documents, and approves the pilot
   blueprint. Then the 8 calibration items and a measured workload report,
   then the owner's approval before the 160 items.
