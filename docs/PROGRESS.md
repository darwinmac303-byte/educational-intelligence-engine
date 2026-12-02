# Progress

Status vocabulary: **Planned → In progress → Implemented → Tested →
Production ready.** Nothing is marked Implemented without code, or Tested
without passing tests.

Last updated: 2026-12-02 (Phase 0.5-B steps B-1 to B-4 implemented and tested; PR open, not merged)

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

## Next actions

1. Phase 0.5-B: the owner reviews the B-1 to B-4 PR, confirms or corrects
   the syllabus maps, supplies the CBSE 2026-27 sample question papers and
   marking schemes and the JEE (Advanced) documents, and approves the pilot
   blueprint. Then the 8 calibration items and a measured workload report,
   then the owner's approval before the 160 items. 0.5-C and later
   milestones are not started; each needs its own approval.
2. Later, only after the owner's explicit go-ahead for Phase 1: Phase 1
   scaffold (Next.js + TS strict + Tailwind, folder structure, env schema,
   Vitest/Playwright/Supabase CLI, CI).
3. Later, only with the owner's approval (Phase 2): connect the existing
   Supabase project as the development environment (needs the project URL
   and anon key added to local env / Vercel by the owner; the service-role
   key never goes in the repo).
