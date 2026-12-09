# EIE Project Master Status Report

**Date:** 2026-12-09. **Repository state audited:** `main` at `a45146f`
(PR #42 merged 2026-12-05). **Prepared by:** Claude (engineering), for the
owner, darwin reddy, in answer to the owner's planning-checkpoint request of
2026-12-09.

**Scope and method.** Audit and report only. No implementation programme
was started, no ADR was accepted, no external model was called, nothing was
deployed, no money was spent and no real student data exists. Sources: git
history and the 42 pull requests, `CLAUDE.md`, every document under
`docs/`, the decision register (`docs/DECISIONS.md`, `docs/decisions/`), the
owner's own messages (re-read for this report, not taken from summaries),
the project files folder, and a fresh run of every check this container can
run (section 1.3). Spent blind and held-out sets were not opened.

Companion documents in this folder:

| File | Contents |
|---|---|
| `EIE_CURRENT_ARCHITECTURE.md` | What is built, how it connects, what is design only |
| `EIE_OPEN_DECISIONS.md` | Every unresolved decision, with verified status |
| `EIE_NEXT_STAGE_ROADMAP.md` | Recommended sequence, with dependencies |
| `EIE_RISK_REGISTER.md` | Technical, educational, security and licensing risks, by severity |

---

## 0. The short version

**What we have built.** A well-tested engineering foundation: a Next.js +
Supabase application with authentication, role-based access, row-level
security on every table, a curriculum model, a question bank with rights
and review gates, practice and timed attempts graded on the server,
evidence-threshold analytics, an admin control centre (read-only views,
exam configuration, manual document intake with two-person review, a
read-only question bank), a deterministic six-part reasoning engine
(understand, place, solve, verify, explain, profile), a Knowledge Layer
schema with 115 draft entries, an offline evaluation harness, reviewer
tooling, and an inventory of 174 official exam documents.

**What works, in the strict sense.** The software does what its tests say
on the local stack: 534 unit tests, 502 integration tests, 402 pgTAP
database checks, 45 browser tests, 408 evaluation-harness tests all pass
today (section 1.3). Access control, data isolation, closed registration,
exam integrity and rights gates are enforced in the database and tested.

**What does not exist yet.** Any educational content a student could rely
on. There are **0 human-reviewed questions** (the bank holds 36 synthetic
fixtures), **0 approved Knowledge Layer entries** (115 drafts), **0
appointed reviewers**, **0 release gates met**, and no confirmed syllabus.
No student-facing feature uses the Phase 1 engine. There is no hosted
environment, no real user, no AI tutor and no model.

**What is blocking us.** Not code. The binding constraints are (1) the
absence of independent human reviewers, without whom no gate can be met
and no content can be approved; (2) owner decisions that are pending
(Knowledge Layer licence wording, the 52 constants and atomic weights,
ADR-032, the 14 EIE-01 conventions, syllabus confirmation, the
security-review decisions); and (3) the absence of reviewed content.

**What we should build next** (detail in `EIE_NEXT_STAGE_ROADMAP.md`): a
short consolidation stage (fix stale tooling and documents, finish
version-bound approvals, ratify or reject the ADRs that code already
depends on), then the **evidence pipeline** (calibration round, first
human-reviewed sets) in parallel with an **internal engine service** that
connects the engine to the admin question workflow. Student learning pages
follow on synthetic accounts and reviewed content only. Adaptive learning
and new exam tracks come last.

---

## 1. Project history

### 1.1 Timeline

| Date | Phase / milestone | PRs | Merge commits |
|---|---|---|---|
| 2026-11-27 | Repository was one commit (README, Python `.gitignore`); owner's master specification | — | `69f80bf` |
| 2026-11-27 → 29 | **Phase 0** architecture and documentation, three rounds of owner decisions | #1, #2, #3 | `33aeaf6`, `e7af851`, `747977d` |
| 2026-12-01 | **Phase 0.5-A** offline evaluation harness (`eval/`, Python 3.12, mock providers) | #4 | `1401f19` |
| 2026-12-02 | Owner switches to iterative build (six new phases). Platform foundation M1–M7, Claude Code environment, knowledge infrastructure, stabilisation review | #6–#13, merged together as #14 | `0903a23` |
| 2026-12-03 | Phase 0.5-B steps B-1..B-4 (EIE-Bench schema v2, draft syllabus maps, blueprint) | #5 | `071dc08` |
| 2026-12-03 | Classifier v3 (suggestion-only); Phase 1 approval record, ADR-029 comparison, ADR-030 | #15, #16 | `35aecfa`, `5975349` |
| 2026-12-03 → 04 | **Phase 1** engine milestones P1-M1..P1-M8 | #17–#25 | `a1aae85` … `9e9189d` |
| 2026-12-04 | Phase 1 closure package; reviewer infrastructure and owner decision documents | #26, #27 | `7b6fce7`, `2c17b30` |
| 2026-12-04 → 05 | **Examination Source Registry** (official, third-party, archived, coaching sources, four source classes) | #28, #29, #30, #32, #36 | `e4c1190`, `1545c20`, `4868f3a`, `dda1c3f`, `a9e1bee` |
| 2026-12-05 | **Platform track** PF-0 design; PF-1 design system and admin access; PF-2 read-only admin and closed registration | #31, #33, #34 | `550fa17`, `8082914`, `927641c` |
| 2026-12-05 | ADR-033 conditional acceptance recorded; security review before real students; exam configuration management | #35, #37, #38 | `8bf635f`, `05e2573`, `00fcc4f` |
| 2026-12-05 | PF-4 manual material intake (three slices); PF-5 read-only question bank | #39, #40, #41, #42 | `eb02506`, `2460928`, `c57e8e7`, `a45146f` |
| 2026-12-09 | Planning checkpoint (this report). PF-5 slice 2 paused | — | — |

PRs #7–#13 were closed unmerged because their commits reached `main`
through #14; #6 is recorded as merged for the same reason. There are no
open PRs. One unfinished commit exists on the platform thread's working
branch (see 1.2, platform track, PF-5).

### 1.2 Phase by phase

#### Phase 0 — Discovery and architecture (2026-11-27 → 29) — Complete

- **Planned:** architecture, product specification, schema design, AI
  strategy, cost estimates, roadmap; no code.
- **Implemented:** `CLAUDE.md` and the core documents
  (`PRODUCT_SPECIFICATION.md`, `SYSTEM_ARCHITECTURE.md`,
  `DATABASE_SCHEMA.md`, `AI_ARCHITECTURE.md`, `CONTENT_PIPELINE.md`,
  `SECURITY.md`, `TESTING.md`, `DEVELOPMENT_ROADMAP.md`, `DECISIONS.md`).
- **Merged:** #1 (`33aeaf6`), #2, #3.
- **Architectural decisions:** ADR-001 (modular monolith on Next.js),
  002 (Supabase Postgres incl. vectors), 003 (Supabase Auth, SSR
  cookies), 004 (service checks + RLS), 012 (test toolchain), 013
  (discard the earlier Python skeleton) **accepted 2026-11-29**. ADR-017
  explicitly not approved. Owner rules: ads only on dashboard and
  curriculum browsing; chapter evidence threshold approved; session
  definition approved; missing answers never imply approval.
- **Tests:** none (documentation only).
- **Limitations:** cost figures (₹37/₹41 per active student, $45–60/month
  beta) are unverified estimates and still are (ADR-017 Proposed).

#### Phase 0.5 — AI feasibility and EIE-Bench (2026-12-01 → 03) — partly done, partly not approved

- **0.5-A (Tested, merged #4):** provider-independent harness in `eval/`
  with mock and replay providers, cost tracking with a spend cap, scoring,
  statistics, reports. ADR-008 accepted for `eval/` only.
- **0.5-B steps B-1..B-4 (Tested, merged #5):** item schema v2, draft
  syllabus maps (CBSE 2026-27, JEE Main 2027, NEET 2026), pilot blueprint,
  `bench` tools, private-store templates. Owner decisions B1–B12
  (English only, CBSE 11–12, original items only, real items in a private
  repository, two blind reviewers + adjudicator).
- **Not done:** 8 calibration items, measured workload, the 160 scored
  items, any human review, 0.5-C to 0.5-E (not approved). **EIE-Bench has
  no real items.** No model has been compared, because no model may be
  called (G-2 pending).
- **Test today:** `eval/` 408 passed, coverage 97.46 % (ruff, mypy clean).

#### Platform foundation M1–M7 (2026-12-02, merged as #14) — Tested

Built in one day as stacked PRs, then independently reviewed
("stabilisation") before merge.

| Milestone | Implemented | Limitations |
|---|---|---|
| M1 Foundation | Next.js app, local Supabase, email + Google sign-in, profiles, roles, enrolments, audit log, feature flags, RLS, CI | Google round trip needs the owner's OAuth client (still missing) |
| M2 Curriculum | Shared catalogue + per-track syllabus versions, API, pages; CBSE 2026-27, JEE Main 2027, NEET 2026 loaded as **draft** | Owner has not confirmed any map; JEE Advanced not mapped |
| M3 Engine core + question bank | Expression evaluator, units, answer-key verification, reference solutions, BM25 classifier, question tables with rights, 36 synthetic fixtures | 34/36 fixture keys verified by computation; classifier accuracy measured on its own tuning data |
| M4 Storage + guardian consent | Not built then (storage arrived in PF-4; consent still not built) | Age and consent policy undecided |
| M5 Practice and timed exams | Cited marking schemes (JEE Main, NEET +4/−1), attempts frozen at start, idempotent answers, server-side grading, review | CBSE has no exam mode; JEE Advanced has no questions |
| M6 Analytics and weakness detection | First-attempt evidence, approved chapter minimums, confirmed vs preliminary, honest empty states | Thresholds provisional (ADR-024 Proposed); recall target missed in the synthetic-student validation |
| M7 Evaluation | Held-out checks, key mutation, parser fuzz | Classifier held-out top-1 52–68 % vs 87–92 % tuned (overfitting exposed) |

Also merged in #14: the Claude Code engineering environment (skills,
agents, guardrail hooks, `check:quick`/`check:full`; ADR-025 Proposed),
and the knowledge infrastructure (source registry, tiers, per-use licences
in the database, PDF/OCR extraction tested on synthetic material only;
ADR-026 Proposed).

#### Phase 1 — Intelligence engine P1-M1..P1-M8 (2026-12-03 → 04) — engineering complete, no gate met

Owner approved the architecture (ADR-030) and order on 2026-12-03, then
the standing authorization to build and self-merge. Detail:
`docs/phase1/PHASE1_CLOSURE.md` and each `docs/phase1/P1-M*_REPORT.md`.

| Milestone | PR / commit | Implemented | Best measured result and what kind | Gate |
|---|---|---|---|---|
| P1-M1 Contracts + Knowledge Layer | #17 `a1aae85` | QR and SolutionGraph contracts; 9 knowledge stores as files mirrored into the DB with RLS; review records bound to version and hash | 84 draft pilot entries (now 115) | n/a |
| P1-M2 EIE-01 understanding | #18 `e85110b`, #19 `91b1d6d` | Deterministic parser (`eie-01/4`) | Blind v2 (agent-written, run once on `eie-01/3`): format 99.4 %, quantity F1 90.9 % | Not met (F1 ≥ 95 %; not human-reviewed) |
| P1-M3 EIE-03 solver | #20 `a6c856b` | Plan-search solver; in-house CAS (`eie-cas/3`); 215-problem ADR-029 comparison | Held-out v2 on `eie-03/2`: 3 of 28 answers wrong (≈ 11 %) | Not met (≤ 1 %) |
| P1-M4 EIE-04 verifier | #21 `bae322a` | Independent verifier, six checks, closed vocabulary; 17-kind mutation harness | Held-out v2 on `eie-04/2`: 755/755 mutants caught, 1/48 correct graphs refuted (2.1 %) | Not met (≤ 2 % false alarms) |
| P1-M5 EIE-05 explanations | #22 `a6cb219` | Template composer from verified graphs, faithfulness checker; no model | Dev, same author: 69/69 faithful | Not met (no human ratings) |
| P1-M6 EIE-06 complexity | #23 `d1f4ee8` | Complexity profile; Bradley–Terry ranking evaluation | No expert judgements exist | Not measured |
| P1-M7 EIE-02 integration | #24 `7698a28` | Classifier `eie-02/4` uses verified solutions, topic tags, concept graph | Dev only; blind v4 blocked (no reviewers) | Not measured |
| P1-M8 Coverage + checkpoint | #25 `9e9189d` | 35 formulas, 17 fact cards (all draft); solver `eie-03/7`; verifier `eie-04/10` with ADR-032 | Dev, same author: solver 30/33 and 20/24 agree with key | Coverage partial; no gate |

**Important architectural change during Phase 1:** after seven independent
review rounds each found new natural wordings where a **wrong** answer was
"verified" (11, 42, 25, 24 … findings per round), verification was
re-scoped. ADR-032 (Proposed, implemented as a restrictive engineering
default) stops the verifier from verifying any graph that uses a formula
added in P1-M8 until a human-reviewed evaluation clears it. The project's
position since then: **"verified" means internally consistent, not
correct.**

**Remaining limitations:** the current engine versions (`eie-01/4`,
`eie-03/7`, `eie-04/10`) have **no** held-out or blind measurement; every
blind set was spent on an earlier version; every key in every set was
written by an agent. Coverage is single-chain numerical questions.

#### Stage E (2026-12-04 → 05) — partly done

The owner acknowledged the closure (2026-12-04) and authorised reviewer
infrastructure, decision documents, a workload breakdown and an
integration **design**; no large integration build.

| Item | Status |
|---|---|
| E1 reviewer infrastructure (`src/server/review/`, `scripts/review.ts`, store outside git) | **Tested on synthetic data** (PR #27). The blind-file read hook proposed in E1 is not built |
| Decision documents (`docs/decisions/`: Knowledge Layer licence and constants, 14 EIE-01 conventions, verification architecture) | Delivered; **none decided** |
| Reviewer workload and 1 % gate statistics (`docs/reviewers/WORKLOAD.md`) | Delivered |
| Integration architecture (`docs/architecture/ENGINE_INTEGRATION.md`) | **Design only**; engine service not built |
| E3 track configuration | Delivered as ADR-033 (PR #38), see platform track |
| E4 targeted coverage | Not started |

#### Examination Source Registry (2026-12-04 → 05) — Implemented (inventory only)

`content/registry/exam_sources.yaml`, checked by `npm run content:check`
(passes today): **174 document records** (170 hashed), 17 gaps, 9
discrepancies (7 open), 16 unverified third-party copies, 4 archived
official copies, 18 surveyed third-party sources, 7 owner uploads awaiting
review. 120 files in the project-files quarantine, never in git. Every
record is forced to `knowledge_layer: excluded`; no licence was granted.
Two earlier claims were corrected in the registry itself (the JEE Advanced
2026 syllabus, papers and provisional keys are still online at unlinked
URLs). Report: `docs/EXAM_SOURCE_REGISTRY.md`.

#### Platform track PF-0..PF-9 (2026-12-05 →) — in progress

| Milestone | Status | PR |
|---|---|---|
| PF-0 audit and design (`docs/architecture/PLATFORM_ARCHITECTURE.md`) | Done (document); ADR-033 accepted with conditions, ADR-034 Proposed | #31 |
| PF-1 design system, app shells, admin access and permissions | Tested | #33 |
| PF-2 read-only admin pages; closed registration | Tested | #34 |
| PF-3 synthetic data and closed registration | **In progress**: registration closed; `is_synthetic` marker; security review written (#37). Synthetic demo seed and invite-only path not built | #34, #37 |
| ADR-033 exam configuration management | Tested, except the engine does not yet read configurations | #38 |
| PF-4 manual material intake | Three slices tested: private bucket, re-hash and byte sniffing, duplicates, provenance classes, rights step, recorded extraction runs, two independent approvals of the exact version. Not built: near-duplicates, chapter-mapping review, OCR in a worker, owner account listed for exclusion | #39, #40, #41 |
| PF-5 question management | Slice 1 tested (read-only bank). **Slice 2 paused at the checkpoint:** one unfinished commit on the platform thread's working branch, database part only (saved question versions, version-bound approvals); one existing database test fails against it; service code, pages, tests and docs not written; no PR. **Not merged, not counted as done** | #42 |
| PF-6 curriculum management, PF-7 student experience, PF-8 platform configuration, PF-9 student management | Planned, not started | — |

### 1.3 Actual test results (run for this report, 2026-12-09, `main` at `a45146f`)

Run in this cloud container against the local Supabase stack.

| Check | Result |
|---|---|
| `npm run check:quick` (guardrails, hook tests, config, data validation, seeds, typecheck, lint, format, unit) | **All 10 passed** |
| Unit tests (Vitest) | **534 passed, 40 skipped** (the skipped ones need the database) |
| Build (`next build`) | Passed |
| DB lint | Passed |
| pgTAP (RLS and schema), 19 files | **402 of 402 passed** |
| Generated types up to date | Passed |
| Integration tests (local database) | **Passed** in the `check:full` run. A second run made while the browser tests were running had one timeout (`complexity.test.ts`, Bradley–Terry gate test, 6.1 s against a 5 s limit): a timing flake under load, not a logic failure |
| E2E (Playwright, mobile + desktop) | **45 passed, 1 skipped** (narrow-screen menu test, skipped on desktop by design) |
| Evaluation harness (`eval/`: ruff, mypy, pytest) | **408 passed, coverage 97.46 %** (after `scripts/dev/eval-env.sh` built the Python 3.12 environment; the first `check:full` attempt failed only because `ruff` was not installed) |
| `npm run eval:engine` (engine evaluation vs committed baseline) | **FAIL: 93 changes, 73 "regressions"**. Cause: the committed baseline `eval/engine/results/latest.json` dates from 2026-12-02 (classifier v2) and was never refreshed. 62 entries are blind-set sections that are no longer run (spent sets, correctly not re-run); 11 are drops on the classifier's own tuning fixtures after the overfitted lexicon was removed in v3; the held-out classifier numbers mostly improved. This is a **stale gate**, not a new defect, but it means the engine regression check has been red on `main` since 2026-12-03 and cannot catch a real regression (risk R-T3) |
| `content:check`, `data:validate` | Passed (0 of 115 knowledge entries may be displayed under an active licence) |

**These are software results. None is evidence of educational
correctness.**

### 1.4 What previous decisions and recommendations got wrong

The owner asked for honesty about mistakes. These are the ones the audit
supports, most important first.

1. **Spending blind and held-out sets on agent-written data and early
   versions.** Ten evaluation sets are now spent, every key was written by
   an agent, and none of the current engine versions has a held-out
   measurement. Each set gave an engineering signal, but the result is
   that we have no trustworthy number for the engine as it stands, and the
   next valid measurement needs human-reviewed sets we do not have.
2. **Patching the verifier review by review.** Seven rounds of fixes
   (P1-M4 to P1-M8) each closed the findings and each next review found
   more. The approach did not converge and consumed much of Phase 1.
   ADR-032's containment was the right move and should have come after the
   second round, not the seventh.
3. **Building student analytics and weakness detection before any real
   content or data** (M6, 2026-12-02). The code is sound and honest about
   evidence, but its thresholds are provisional, rest on Proposed ADRs
   (010, 024) and cannot be calibrated without real responses. It was
   built early because the build-first directive asked for it; it should
   be treated as scaffolding.
4. **Two generations of engine code and four review mechanisms** (risk
   R-T1, R-T2). The 2026-12-02 engine core (`verify.ts`, `symbolic.ts`,
   `classify.ts`) still serves the student practice path, while the Phase
   1 engines (`verifier/`, `cas/`, `solver/`) serve evaluation only. Both
   use the word "verified" for different things. Reviews are recorded in
   the knowledge YAML + DB, the question publication trigger, the intake
   approvals table and the file-based reviewer store. This is unnecessary
   complexity that we created.
5. **Code ahead of governance.** Under the standing authorization, code on
   `main` now depends on fourteen Proposed ADRs (018–027, 031, 032, 034,
   plus 010 for analytics). Each was a reasonable engineering default, but
   the owner has accepted only seven ADRs. The register no longer reflects
   what the system actually is (`EIE_OPEN_DECISIONS.md` §3).
6. **Stale evidence of health.** The engine evaluation gate has failed on
   `main` since 2026-12-03 and was recorded as "predates this change"
   instead of being fixed, so `check:full` can never be fully green.
7. **Documentation drift.** `PROGRESS.md` still showed merged work as "PR
   open, not merged" and "CI pending", its phase table listed every phase
   as Planned, `SYSTEM_ARCHITECTURE.md` said "nothing implemented", and
   the security review's summary still said uploads were not built.
   Corrected in this PR (section 4).
8. **Two factual errors in earlier reports:** the 2026-12-04 registry
   report said no official JEE Advanced syllabus was online (wrong,
   corrected 2026-12-05); the 2026-12-05 security review said staff MFA is
   a paid Supabase feature. Supabase's documentation says TOTP MFA "is
   free to use and is enabled on all Supabase projects by default"; only
   phone MFA is a paid add-on. Corrected in this PR. The blocker is
   implementation, not cost.
9. **A recommendation that changed between documents.** The Phase 1
   closure recommended the "solution rule" (P2) for EIE-01 quantities; the
   later decision document recommends the "text rule" (P1). The reversal
   is explained in `docs/decisions/EIE-01_CONVENTIONS.md` §0, but the
   owner should know the earlier advice was withdrawn.
10. **Documentation volume.** About 760 KB of Markdown for a project with
    no content yet. Thoroughness was asked for, but the volume now makes
    drift likely (item 7) and review expensive. The roadmap proposes
    consolidation.

Decisions that the audit supports as **right**: keeping the engine out of
the student path until gates are met; grading students only against keys;
closing registration; quarantining exam documents outside git with
hashes; making no track active automatically; refusing to treat agent
review as human review; and the in-house CAS default (0 wrong on the
215-problem comparison, where the library alone gave 7 wrong).

---

## 2. Current technical architecture (summary)

Full detail: `EIE_CURRENT_ARCHITECTURE.md`. One Next.js application with
three surfaces (public, student, `/admin`) over one service layer
(`src/server/`) and one Supabase Postgres database (19 migrations, RLS on
every public table). The engine lives in `src/server/engine/` and is
deterministic TypeScript with no model. The Knowledge Layer is canonical
YAML in `knowledge/` mirrored into the database by a generated seed.
Evaluation is split between TypeScript scripts (`scripts/evaluate-*.ts`)
and the Python harness (`eval/`). Reviewer tooling is a CLI with a store
outside git.

| Component | State |
|---|---|
| App shell, design system, auth, roles, RLS | Implemented and tested |
| Curriculum (draft syllabi), question bank, attempts, analytics | Implemented and tested; content is synthetic |
| Admin: overview, exams + configuration, Knowledge Layer coverage, engine status, audit log, library (intake), question bank (read-only) | Implemented and tested |
| Engine EIE-01..06 | Implemented and tested on development data; no gate met; not connected to students |
| Engine service, engine reading exam configurations, admin "Analyse" | **Design only** |
| Knowledge Layer | Schema and tooling tested; 115 draft entries; 0 approved; solution bank empty |
| Reviewer tooling | Tested on synthetic data; 0 reviewers |
| AI gateway, tutor, retrieval/embeddings, pgvector, workers, ads module, recommendations | **Not built** (`pgvector` is not even enabled) |

---

## 3. Website development

### 3.1 Admin portal (`/admin`)

| Area | Working (tested) | UI only / partial | Missing |
|---|---|---|---|
| Overview | Real counts from the DB, synthetic counted apart, small cells suppressed; feature flags; module status; pending decisions | — | Live engine health, activity feed |
| Content management / Knowledge Layer | Coverage per track and status (read-only) | — | Editing, review queue for entries, promotion (blocked on licence) |
| Document upload and ingestion (Library) | Upload to private bucket, re-hash, type sniffing, exact duplicates, provenance classification history, rights step, recorded extraction runs, segment view, two independent approvals of the exact version | Extraction run is recorded, not executed in a worker; no OCR in the app | Near-duplicates, chapter mapping review, segment editing and versions, virus scanning, KL promotion (blocked) |
| Question management | Read-only bank: filters, detail with key, placements, explanations, provenance; content staff only | Draft editor and version-bound review queue paused (unfinished commit, not merged) | Editor, review queue, engine "Analyse", bulk import |
| Examination configuration | Versioned configurations per track, validation, immutability, audit, separate publish / put-into-use / status steps, CBSE classes 8–12 allowed; no automatic activation | — | Engine does not read configurations (ADR-033 item 3); no track is active |
| Student management | — | — | PF-9 not started (no account list, no audited detail view) |
| Evaluation monitoring | Engine page shows capability versions, provisional gates, "no gate met" | Reads committed results only | Reviewer-round progress, agreement statistics in the UI |
| Engine monitoring | As above | — | Run-time metrics (nothing runs at request time) |
| Audit log | Filtered, paged read for `audit.read` holders | — | Retention policy; service-role writes are not audited |
| Platform settings | — | — | PF-8 not started |

### 3.2 Student portal

| Feature | State |
|---|---|
| Authentication | Email + password sign-in **working**; email confirmation required; Google sign-in coded but needs the owner's OAuth client; **registration closed**; **no password recovery flow**; no MFA |
| Onboarding | **Not built.** The dashboard has a profile form (class 9–12/dropper, date of birth, language) and track enrolment |
| Examination selection | Working for synthetic accounts and staff only: tracks are `internal`/`planned`, none `active`, so an ordinary signed-in account sees no track (by design, ADR-033) |
| Subject and chapter navigation | Public curriculum pages per track, labelled draft, with gaps and sources (working, read-only). No student "Learn" hierarchy with progress |
| Learning materials | **Not built** (no reviewed lesson content exists; KL display blocked) |
| Question practice | **Working** end to end on 36 synthetic fixtures labelled as synthetic and unreviewed: choose track/subject, answer, immediate check against the fixture key, submit, result |
| Mock examinations | Timed tests with server-side deadlines and +4/−1 marking for JEE Main and NEET **working** on fixtures; CBSE has no exam mode; **full-length mocks not built** (patterns not confirmed, too few questions) |
| Solutions and explanations | Shows the stored key; explanations only where a fixture has one; no engine solutions or explanations shown (blocked by gates) |
| Performance analytics | **Working** on real attempts: per-track evidence, honest "not enough evidence" empty states, confirmed vs preliminary. Thresholds provisional |
| Adaptive learning | **Not built.** Contracts only, in design (`ENGINE_INTEGRATION.md` §6.4) |

The student pages are functional development screens on the PF-1 design
system; the PF-7 student experience (Home, Learn, Progress, onboarding) is
not started.

---

## 4. Knowledge Layer and educational resources

### 4.1 Architecture

Nine stores in `knowledge/*.yaml` (formulas, constants, elements, fact
cards, misconceptions, sub-concepts, concept graph, solution bank,
reviewers), validated by `src/server/knowledge/check.ts` and mirrored into
the database (`20261203100000_knowledge_layer.sql`, ADR-031 Proposed).
Every entry carries origin, author, source, licence, version, content
hash, status (draft → agent-prechecked → reviewed → adjudicated →
approved; retired) and permitted uses. Effective uses = permitted uses ∩
licence (status is **not** yet part of the calculation; see open decision
D-2).

### 4.2 Coverage (all drafts, `agent:claude`, unreviewed)

| Store | Entries |
|---|---|
| Formulas | 35 (16 pilot + 19 P1-M8; the 19 are "not cleared" under ADR-032) |
| Constants | 17 (CODATA 2018) |
| Elements / atomic weights | 35 (IUPAC) |
| Biology fact cards | 17 |
| Misconceptions | 4 |
| Sub-concepts | 7 |
| Concept edges | 12 |
| Verified solution bank | **0** |
| Approved entries | **0 of 115** |

Chapter coverage (at least one formula or fact card), from the Phase 1
closure: CBSE Physics 11/28, Chemistry 4/19, Mathematics 3/26, Biology
14/32; JEE Main Physics 9/20, Chemistry 4/20, Mathematics 3/14; NEET
Physics 9/20, Chemistry 4/20, Biology 7/10; **JEE Advanced 0** (map not
built); **CBSE 8–10, NIFT, Olympiads, IIT Foundation: nothing**.

### 4.3 Approval, versioning, provenance, licensing

- **Two-reviewer approval:** enforced in code for Knowledge Layer entries
  (two accepts bound to version and hash), for intake documents (two
  independent approvals of the exact version hash, uploader/extractor
  excluded), and for question publication (two approvals for AI-generated,
  one for other origins, author excluded). Question approvals are **not
  yet bound to the exact version** (paused PF-5 slice 2). The owner
  exclusion list (`private.owner_accounts`) is empty, so "the owner does
  not count" is not yet effective for intake.
- **Versioning:** knowledge entries (version + hash), exam configurations
  (immutable versions), intake documents (version hash over segments).
  Questions have a version column but no saved version history yet.
- **Provenance:** origin class, source and licence on every entry and
  question; four source classes in the registry (official, verified third
  party, unverified third party, owner-supplied awaiting review).
- **Licensing:** `eie-engineering-knowledge-v1` is **draft**, so the 63
  EIE-drafted entries have no effective use. `codata-2018` and
  `iupac-standard-atomic-weights` have no licence recorded, so the 52
  constants and atomic weights have none either. NTA requires prior
  permission to reproduce; JEE Advanced, NIFT and HBCSE reserve all
  rights; CBSE publishes no reuse terms. Official question, solution or
  marking-scheme text may not enter the bank, benchmark, retrieval or
  student pages without a recorded licence. **Legal review (CA-2) not
  done.**

### 4.4 Sources

- **Official (in the registry, quarantined):** CBSE 2026-27 curricula
  IX–XII, sample papers and marking schemes for X and XII, 31 board paper
  sets and 27 marking-scheme sets (hashed in place); JEE Main 2027 and
  2026 syllabus/bulletins, 9 April-2026 and 11 2025 shifts, 2026 Session
  1 and 2 final keys; JEE Advanced papers 2016–2026, 2026 syllabus and
  provisional keys; NEET 2026 syllabus, bulletins and keys; NIFT 2027
  bulletin and prospectus; HBCSE Olympiad brochures and RMO 2026.
- **Unofficial (recorded, never used):** Aakash and Sri Chaitanya keys
  and solutions (coaching keys never override official ones; measured
  agreement 48/48, 52/54, 176/180, 178/180); CollegeDekho/Collegedunia
  syllabus copies; Delhi DoE and AEES Class VIII lists. ALLEN, PW,
  Narayana and Resonance material is behind OTP or lead forms and was not
  retrieved.

### 4.5 Missing material (registry §8)

JEE Advanced 2027 syllabus (not yet published) and 2026 final keys; JEE
Main January 2026 papers (never published by NTA); most 2025 JEE Main
shifts and their keys; NEET question papers (NTA publishes keys only) and
the 2025 final key; NEET/JEE 2027 documents (not out); CBSE 2026 Class X
Maths Basic paper; NIFT detailed syllabus (to extract); Olympiad
first-stage papers (MTAI, IAPT not visited).

### 4.6 Manual PDF ingestion readiness

**Ready for internal use by staff on the local stack:** upload, hashing,
classification, rights, extraction record and two-person approval work and
are tested. **Not ready:** extraction runs in the request path (no
worker), OCR for scanned PDFs is not wired in the app, no near-duplicate
check, no chapter-mapping review, no virus scan, and nothing can flow into
the Knowledge Layer (blocked on the licence decision). There is no hosted
environment, so the owner cannot upload yet except on a local machine.

### 4.7 Educational coverage gaps (by exam, subject, class)

| Track | Syllabus status | Questions (reviewed) | Knowledge entries (approved) |
|---|---|---|---|
| CBSE 11–12 (PCMB) | Draft map, unconfirmed | 0 (fixtures only) | 0 |
| CBSE 8–10 | Configurable (classes 8–12 allowed), no map, `classes` table has no 8 | 0 | 0 |
| JEE Main | Draft map (2027), unconfirmed | 0 | 0 |
| JEE Advanced | No map (documents registered) | 0 (no fixtures) | 0 |
| NEET (UG) | Draft map (2026), unconfirmed | 0 | 0 |
| NIFT, Olympiads, IIT Foundation | Long-term scope; documents partly registered; no configuration | 0 | 0 |

---

## 5. Evaluation and educational reliability

| Question | Answer |
|---|---|
| Existing benchmarks | EIE-Bench v1: schema, blueprint, tooling; **no real items**. Engine dev sets and spent agent-written blind/held-out sets (classifier v2, v3; understanding v1, v2; solver v1, v2; verifier v1, v2) |
| Evaluation datasets | All agent-written; current versions measured only on development data |
| Complexity profiling | EIE-06 computed for 96 dev items, all single-formula; no expert judgements; gate not measured |
| Human-review infrastructure | Reviewer kit (`docs/reviewers/`), agreement template (not lawyer-reviewed), CLI tool with assignment, packets, agreement statistics, adjudication, freeze manifests, audit; tested on synthetic data |
| Blind-set safeguards | Blind evaluation runs once per frozen version (`EIE_BLIND_EVAL=1`), aggregates only; sets hashed; spent sets listed and never re-read; the real store refuses to live inside the repo. Not yet built: a hook that blocks agents from reading blind files (E1 follow-up) |
| Reviewer workload | Physics reviewer 45–85 h for the first round, 88–91 % of it the solver/verifier held-out set (`docs/reviewers/WORKLOAD.md`); 600–750 items must first be written by someone other than the engine's author |
| Statistics | Clopper–Pearson one-sided 95 % upper bound; the 1 % gate needs at least 299 answered items with 0 wrong (more if any error, or if read per track) |
| Actual educational accuracy evidence | **None.** No human has reviewed any item, key, entry or explanation |
| Unmet release gates | All seven (EIE-01 to EIE-06, end to end) plus "knowledge entries approved: 0 of 115" |

**What EIE can do reliably today** (software facts, tested): keep student
data isolated; refuse access by role; grade an answer against a stored key
by computation, with units and tolerance; keep exam keys hidden during a
running exam; refuse to publish without independent approvals (for signed
in users); keep unlicensed material out of student-facing paths; record
provenance and hashes; abstain rather than guess in the engine.

**Demonstrated only on synthetic or agent-written data:** parsing
question format and quantities; chapter placement; solving single-chain
numerical problems; verification catching planted errors; faithful
template explanations; complexity scores.

**Unproven:** whether any of those are correct on real exam questions;
whether "verified" ever coincides with "correct" at the 1 % level; whether
the syllabus maps are right; whether weakness detection helps students;
any performance or capacity claim (no load test); anything involving a
model.

---

## 6. Outstanding decisions (summary)

Verified against the owner's own messages of 2026-11-29, 2026-12-03,
2026-12-04 and 2026-12-05. Full table with evidence: `EIE_OPEN_DECISIONS.md`.

| Decision | Status |
|---|---|
| ADR-029 symbolic algebra | **Pending** (ADR Proposed). Direction set 2026-12-03 and preserved 2026-12-04: in-house first; library only if evaluation supports it. In-house implemented; no library added |
| Knowledge Layer licence | **Pending.** The owner's 2026-12-04 scope is the reference; final wording not approved (reaffirmed 2026-12-05). Registry and code unchanged (licence draft) |
| Constants and atomic weights (52) | **Pending.** Investigation delivered; no decision |
| EIE-01 parsing conventions (14) | **Pending.** All 14 presented individually; owner retains final authority |
| ADR-032 formula and answer verification | **Pending, not accepted** (owner 2026-12-04). A restrictive version is implemented as an engineering default |
| G-2 hosted models / AI tutor | **Pending** (2026-12-04 and 2026-12-05: keep pending). Restrictive default in force |
| ADR-033 exam configuration | **Conditionally approved** 2026-12-05 (seven conditions); **implemented** (PR #38) except engine use of configurations |
| CBSE Classes 8–10 | **Approved as long-term scope**, configuration only, not activated (2026-12-05) |
| Security approval before real students | **Required, not given.** Review written; five owner decisions open; blocking gaps unimplemented. Registration closed (implemented) |

---

## 7. Security and operational readiness (summary)

Full audit: `EIE_RISK_REGISTER.md` §2 and
`docs/security/REAL_USER_SECURITY_REVIEW.md`.

**Immediate security defects:** none that can harm a real person today,
because no hosted environment and no real account exist. Several gaps
would be defects the moment real users arrived; the most serious are:
no staff MFA; service-role writes bypass the publication-review trigger
and are not audited; question approvals are not bound to the exact
version; the owner exclusion list is empty; no rate limiting; no password
recovery; no DPDP consent, export or deletion; no backup plan. The engine
classify endpoint is reachable by any signed-in account and returns
advisory output (low risk, noted).

**Production deployment readiness: not ready**, and not requested. There
is no hosted project, no deploy pipeline, no backups, no monitoring, no
load test, and no legal review.

---

## 8. Risks (top five)

Full register: `EIE_RISK_REGISTER.md`.

1. **No independent human reviewers** → no gate, no approved content, no
   path to students. Critical.
2. **Engine correctness unknown on real questions**; "verified" has been
   shown to accept wrong readings. Critical for any student release.
3. **Licensing**: no reusable official question text; Knowledge Layer
   licence undecided; legal review not done. High.
4. **Governance debt**: code depends on Proposed ADRs; documentation
   drifts. High.
5. **Duplicate engine generations and review mechanisms**; stale engine
   regression baseline. Medium–High.

---

## 9. Recommendation (summary)

See `EIE_NEXT_STAGE_ROADMAP.md`. In dependency order:

1. **Stage C — Consolidate (1–2 weeks, engineering, no owner blockers):**
   refresh the engine evaluation baseline; finish version-bound question
   approvals and refuse service-role publishing; list the owner's account;
   unify the review model in design; retire or rename the older engine's
   "verify"; consolidate `PROGRESS.md`. Owner in parallel: decide the
   Knowledge Layer licence wording, constants, ADR-032, and batch-ratify or
   reject the Proposed ADRs that code depends on.
2. **Stage V — Evidence (needs reviewers):** reviewer recruitment path,
   calibration round, then the first human-reviewed sets, starting with
   one track and one subject (recommended: JEE Main Physics).
3. **Stage I — Internal engine integration (parallel with V):** engine
   service, engine reads exam configurations, admin "Analyse" on draft
   questions with honest labels. Nothing to students.
4. **Stage L — Core student learning loop on synthetic accounts and
   reviewed content only:** onboarding, Learn, practice, review, progress.
5. **Later:** Knowledge Layer coverage targeted at reviewed chapters;
   adaptive foundations once real response data exist; new tracks as
   configuration records, never activated without the owner.

---

## 10. Documentation corrections made in this PR

| File | Correction |
|---|---|
| `docs/PROGRESS.md` | Header now dated 2026-12-09 and points here; PF-4, PF-5 and ADR-033 rows no longer say "CI pending" (PRs #38, #41, #42 merged with CI green); the 2026-12-02 M1–M7 rows no longer say "PR open, not merged" (merged in #14 as `0903a23`); the old P0–P13 phase table is marked superseded; checkpoint entry added; PF-5 paused work recorded as not merged |
| `docs/SYSTEM_ARCHITECTURE.md` | Status line said "Planned (Phase 0). Nothing in this document is implemented yet"; now states what is implemented and what is not, and points to `docs/status/EIE_CURRENT_ARCHITECTURE.md` |
| `docs/security/REAL_USER_SECURITY_REVIEW.md` | Summary row 5 said uploads were not built (PF-4 built them); the MFA cost statement corrected (TOTP MFA is free on Supabase; phone MFA is the paid add-on), in §1 and §11 |
| `docs/architecture/PLATFORM_ARCHITECTURE.md` §4 | Said no route imports the engine and a lint rule enforces it; in fact `/api/v1/engine/classify` imports `@/server/engine` and the rule only enforces the entry point. Wording corrected |
| `docs/EXAM_SOURCE_REGISTRY.md` §2 | Totals were the 2026-12-04 figures (159 records); now the current `content:check` figures with a dated note |
| `docs/PHASE1_APPROVAL.md` §6, §8 | Marked as the 2026-12-03 snapshot (PRs #5, #15, #16 have since merged) |

No ADR status, licence, rights classification, test or code was changed.
