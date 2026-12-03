# CLAUDE.md — Permanent Engineering Instructions for EIE

This file is the standing brief for any engineer or AI agent working in this
repository. Read it before changing anything. When it conflicts with an
older doc, this file wins; when the project owner says otherwise in writing,
the owner wins and this file is updated.

## 1. What we are building

EIE (Educational Intelligence Engine) is an exam-preparation platform for
Indian students, launching with four **separate** tracks: CBSE, JEE Main,
JEE Advanced and NEET. It has two halves:

- **EIE Platform** — the student-facing web app (auth, dashboard, curriculum,
  practice, exams, analytics, AI tutor, ads policy).
- **EIE Intelligence Engine** — retrieval, verification, question generation
  and model evaluation. This is the long-term moat. It is not "a chatbot".

Full requirements: `docs/PRODUCT_SPECIFICATION.md`.

## 2. Current phase

See `docs/PROGRESS.md` for the live status. The roadmap is in
`docs/DEVELOPMENT_ROADMAP.md`. **Do not skip a phase's dependencies to make
visible progress.** The owner reviews at the end of every phase.

## 3. Stack (owner-preferred stack from the master specification; ADR-001, 002, 003, 004, 012 and 013 were accepted by the owner on 2026-11-29, ADR-008 for `eval/` only on 2026-12-01, and ADR-030 (Phase 1 architecture) on 2026-12-03; every other ADR in `docs/DECISIONS.md` stays Proposed until accepted individually)

| Layer | Choice |
|---|---|
| App | Next.js (App Router) + React + TypeScript (strict) |
| Styling | Tailwind CSS |
| Backend | Next.js server code (Route Handlers / Server Actions) calling a modular service layer in `src/server/` |
| DB | Supabase Postgres + pgvector |
| Auth | Supabase Auth (via `@supabase/ssr`) |
| Storage | Supabase Storage |
| Validation | Zod at every trust boundary |
| Tests | Vitest (unit/integration), Playwright (E2E), pgTAP (DB/RLS) |
| Hosting | Vercel |
| AI | Hosted foundation-model APIs behind a provider-agnostic gateway. Python 3.12 is **ACCEPTED for `eval/` only** (offline evaluation harness; ADR-008, 2026-12-01). Python in `workers/` or any other component is **PROPOSED, NOT APPROVED** |

Adding any service, dependency or paid API requires a line in
`docs/DECISIONS.md` explaining why.

## 4. Repository layout (target, created in Phase 1)

```
src/
  app/                 Next.js routes (UI + route handlers only, no business logic)
  components/          Reusable UI
  server/              Service layer — the only place business logic lives
    auth/ curriculum/ questions/ exams/ analytics/ tutor/ ai/ ads/
  lib/                 Shared pure utilities, Zod schemas, types
supabase/
  migrations/          SQL migrations — the only way the schema changes
  tests/               pgTAP tests incl. RLS
  seed/                Non-production seed data, clearly labeled
eval/                  Model & retrieval evaluation harness (offline)
workers/               Background jobs (ingestion, embedding, verification)
docs/                  Project documentation (see §9)
```

## 5. Non-negotiable rules

1. **Never claim something works unless it was run and tested.** Report test
   failures verbatim. Status words have fixed meanings: *Planned → In
   progress → Implemented → Tested → Production ready*.
2. **Never fabricate** credentials, data, syllabus content, sources, question
   answers, benchmark numbers or test results.
3. **Never show fake statistics.** Dashboards show real data or an honest
   empty state ("Not enough attempts yet").
4. **Exam tracks stay separate.** Never assume CBSE, JEE and NEET share a
   pattern, difficulty, marking scheme or objective. Shared content is linked
   explicitly via mapping tables, never implied.
5. **Every piece of educational content is traceable**: origin, source,
   licence, version, review status. Content is published only through the
   pipeline in `docs/CONTENT_PIPELINE.md`. AI-generated questions need two
   human approvals and are never labelled as official exam questions.
6. **Numerical answers are verified by computation** (symbolic/numeric)
   where possible, not trusted from model confidence. No model ships
   without passing the EIE-Bench thresholds (`docs/AI_ARCHITECTURE.md` §3).
7. **No capacity claim without a measurement.** Performance targets are
   objectives until a load test proves them (`docs/TESTING.md` §5).
8. **Security**: RLS on every table holding user data; service-role key only
   in server code; validate all inputs server-side; no secrets in git.
9. **Schema changes only through migrations** in `supabase/migrations/`.
10. **No ads in lessons, practice, before full-length mocks, or during any
    exam**; ads only where `docs/PRODUCT_SPECIFICATION.md` §4.8 allows. Ads are a
   feature-flagged module that can be switched off globally.
11. **Cost discipline**: cache model responses and embeddings, never
    re-embed unchanged content, no always-on GPUs.

## 6. Approval required from the owner before

- Purchasing services, paid subscriptions, or paid API usage beyond free
  tiers/credits already approved.
- Starting any GPU instance.
- Destructive database operations or deleting project data.
- Changing production credentials.
- Public deployment.
- Any irreversible change.

Everything else (code, docs, tests, refactors, research, plans) proceeds
without asking.

**Standing merge authorization (owner, 2026-12-03).** Claude may merge
routine internal PRs itself, only through `node scripts/dev/merge-pr.mjs`,
when all seven conditions in `docs/PHASE1_APPROVAL.md` §0 hold (approved
scope; required CI green on the exact final commit; tests and security
checks pass; no unresolved high-severity issue; no benchmark content,
credentials or private data exposed; no spending, external service or
production change; no required human educational or legal review
bypassed). Otherwise fix it, or escalate a genuine decision. Hosted or
external AI models, contacting outside people, spending, deploying and
claiming a release gate without human-reviewed evidence still need the
owner.

## 7. Engineering standards

- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`. No `any`
  without a comment explaining why.
- Business logic lives once, in `src/server/`. Routes and components call it.
- Errors: typed result/error objects in the service layer; route handlers map
  them to HTTP status codes. Never leak stack traces or SQL to clients.
- Logging: structured (JSON) server logs; never log passwords, tokens, or
  full student PII.
- Dependencies: justify each one; prefer the platform and the standard library.
- Accessibility: keyboard navigable, WCAG AA contrast, semantic HTML,
  screen-reader labels, mobile-first.
- Commits: small, logical, conventional-commit style (`feat:`, `fix:`,
  `docs:`, `chore:`, `test:`). Work on a branch and open a PR; do not push
  to `main` directly.

## 8. Testing

See `docs/TESTING.md`. Minimum before merging a PR: typecheck, lint, unit
tests for changed services, and RLS tests for any migration that touches a
user-data table.

## 9. Documentation duties

Update the relevant doc in the same PR as the change:

| Doc | Update when |
|---|---|
| `docs/PRODUCT_SPECIFICATION.md` | Requirements change |
| `docs/SYSTEM_ARCHITECTURE.md` | Components, boundaries or data flow change |
| `docs/DATABASE_SCHEMA.md` | Any migration |
| `docs/AI_ARCHITECTURE.md` | Models, retrieval, prompts, verification, evaluation, weakness detection change |
| `docs/CONTENT_PIPELINE.md` | Content intake, rights, validation or review workflow change |
| `docs/SECURITY.md` | Auth, RLS, secrets, data handling change |
| `docs/DEVELOPMENT_ROADMAP.md` | Phase scope or order changes |
| `docs/DECISIONS.md` | Any significant technical decision (append an ADR) |
| `docs/TESTING.md` | Test strategy or tooling changes |
| `docs/PROGRESS.md` | Every PR that completes or starts work |

## 10. Claude Code environment

Details: `docs/CLAUDE_CODE.md`. In short:

- **Procedures** live in `.claude/skills/` (architecture, backend, Supabase
  security, frontend, content ingestion, curriculum, question authoring,
  answer verification, classification, benchmarks, educational QA,
  performance, review, release readiness, parallel work). Follow the matching
  skill instead of improvising a procedure.
- **Independent checks** go to `.claude/agents/`: a different agent verifies
  what one produced (subject validators re-solve blind; `code-reviewer`
  reviews diffs it did not write). Disagreements are settled by computation or
  a cited source, never by vote.
- **Hooks catch** common breaches of the rules in §5 and §6 that can be checked mechanically
  (direct merges outside `scripts/dev/merge-pr.mjs`, pushes to main, deploys, hosted-DB commands, secrets, hand edits
  of generated files or applied migrations; doc duties at Stop). They fail
  open and are not a security boundary; branch protection, RLS and CI are.
  Do not work around a hook; if one is wrong, fix the guardrail and its test in a PR.
- Before opening or updating a PR: `npm run check:quick`; at milestones
  `npm run check:full`, and report SKIPPED checks as not run.

