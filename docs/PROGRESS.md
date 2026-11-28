# Progress

Status vocabulary: **Planned → In progress → Implemented → Tested →
Production ready.** Nothing is marked Implemented without code, or Tested
without passing tests.

Last updated: 2026-11-27 (after owner review of the product specification)

## Phase status

| Phase | Status |
|---|---|
| P0 Discovery & architecture | In progress — docs updated with owner decisions; awaiting final owner approval of PR #1 (not merged) |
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
- 2026-11-27 — `.gitignore` replaced with a Node/Next.js version (keeps
  Python entries for future `eval/` and `workers/`).

## Not done (by design in Phase 0)

- No frontend, no database tables, no Supabase connection, no model calls,
  downloads or training, no paid services.

## Pending owner input

See `PRODUCT_SPECIFICATION.md` §7 (content sources, CBSE classes, language,
monetisation, age policy, phone OTP, ad policy, reviewers) and the approval
items in Phase 1 (connecting Vercel and the Supabase dev project).

## Next actions (after approval)

1. Phase 1 scaffold: Next.js + TS strict + Tailwind, folder structure, env
   schema, Vitest/Playwright/Supabase CLI, CI.
2. Connect the existing Supabase project as the development environment
   (needs the project URL and anon key added to local env / Vercel by the
   owner; the service-role key never goes in the repo).
