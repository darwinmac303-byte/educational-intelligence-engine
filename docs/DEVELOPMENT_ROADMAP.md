# Development Roadmap

Status of each phase is tracked in `PROGRESS.md`. The owner reviews at the
end of every phase. A phase starts only when its dependencies are done.

## 1. Dependency graph

```
P0 Architecture
 └► P1 Dev environment & infrastructure
     └► P2 Supabase & DB foundation (auth, profiles, RLS framework)
         ├► P3 Curriculum & knowledge infrastructure
         │   └► P4 Question bank & content management
         │       ├► P5 Model evaluation  (needs eval items from P4)
         │       │   └► P6 RAG & intelligence
         │       │       └► P7 AI tutor
         │       └► P8 Exam engine        (needs bank; independent of AI)
         │           └► P9 Analytics & recommendations
         └──────────────► P11 Admin (starts with P4 review tools, grows each phase)
 P10 Frontend & student experience — design system starts in P1; screens land
     with each feature phase; P10 is the polish/integration pass.
 P12 Security, performance, QA  (continuous; formal pass before P13)
 P13 Deployment & controlled beta
```

P5–P7 (AI track) and P8–P9 (exam track) can run in parallel once P4 is done.

## 2. Phases

### P0 — Discovery & architecture *(this PR)*
Deliverables: CLAUDE.md, all docs in `docs/`, `.gitignore` for Node.
Exit: owner approves architecture, stack and open decisions.

### P1 — Dev environment & infrastructure
- Next.js (App Router) + TS strict + Tailwind + ESLint + Prettier scaffold.
- Folder structure from CLAUDE.md §4; `server-only` boundaries; env schema
  (Zod) with `.env.example`.
- Vitest, Playwright, Supabase CLI local stack, pgTAP harness.
- GitHub Actions CI: typecheck, lint, unit tests, build; Dependabot.
- Link Vercel (Hobby, previews only, not public launch) — **owner approval
  to connect accounts**.
- Design tokens + base components (Button, Input, Card, Layout) with a11y.
Exit: CI green on an empty-but-real app; local Supabase runs.

### P2 — Supabase & database foundation
- Connect the existing Supabase project as the *dev* environment.
- Migrations: `profiles`, `user_roles`, `student_track_enrollments`,
  `guardian_consents`, `audit_log`, `feature_flags`; RLS + tests.
- Auth flows: sign-up, verify email, login, logout, reset; middleware.
- Onboarding: class + track selection.
Exit: auth E2E tests pass; RLS tests prove isolation.

### P3 — Curriculum & knowledge infrastructure
- Curriculum tables + track maps + syllabus versions + sources.
- Import pipeline from reviewed CSV/YAML (not hand edits in prod).
- Load official syllabi with source references for the four tracks
  (content entry needs owner/reviewer input).
- `knowledge_documents`/`knowledge_chunks` tables, pgvector enabled,
  chunking job (embedding deferred until P5 chooses a model).
Exit: full hierarchy browsable via API; provenance on every row.

### P4 — Question bank & content management
- Question, options, answers, explanations, mappings, review workflow.
- Admin review UI (minimal), import tool, duplicate detection (hash).
- Build the evaluation item set (needed by P5).
Exit: approved questions queryable by track/concept/difficulty; answers
hidden by RLS.

### P5 — Foundation model evaluation
- `eval/` harness: provider-agnostic runner, scoring, report.
- Run candidates on the eval set — **paid API usage; owner approves a
  budget first** (estimate in §3).
- Choose embedding model by retrieval recall; write ADR for model routing.
Exit: evaluation report + ADR with chosen models and per-answer cost.

### P6 — RAG & intelligence
- AI gateway, embedding job + cache, hybrid retrieval, reranking,
  retrieval eval in CI (offline fixtures).
- Verifier worker (SymPy/units) and its hosting decision (ADR + cost).
- Question generation pipeline with validation (drafts only).
Exit: retrieval and answer-accuracy targets met on held-out set.

### P7 — AI tutor
- Conversations, streaming, explain/simpler/alternative/why-wrong flows,
  citations and confidence labels, quotas, moderation.
Exit: tutor eval suite passes thresholds; cost per answer within budget.

### P8 — Examination & assessment engine
- Templates, sections, frozen attempts, autosave with idempotency, offline
  queue, server timer, transactional submit + scoring, auto-submit cron,
  result analysis, practice mode.
- Concurrency/load test of answer-save and submit paths.
Exit: no-data-loss tests (refresh, offline, double submit) pass.

### P9 — Analytics & recommendations
- Incremental stats on submit, mastery estimates with intervals, weakness
  thresholds, recommendations with evidence.
Exit: dashboard metrics reproducible from raw responses.

### P10 — Frontend & student experience
- Dashboard, practice, exam UI, tutor UI, profile; mobile-first, a11y audit,
  performance budget.

### P11 — Admin dashboard
- Curriculum, content review, exam assembly, ads config, user support,
  audit views.

### P12 — Security, performance & QA
- OWASP review, RLS audit, load test (target in PRODUCT_SPECIFICATION §5),
  accessibility audit, privacy/DPDP checklist, backup/restore drill.

### P13 — Deployment & controlled beta
- Separate production Supabase project, Vercel Pro, domain, monitoring,
  consent flows live, invite-only beta — **all require owner approval**.

## 3. Cost estimates

All figures are planning estimates to be re-checked against official
pricing pages before any spend. USD unless noted; ₹ ≈ 85 per USD
assumed.

### 3.1 Development (P1–P12)

| Item | Cost | Notes |
|---|---|---|
| GitHub | $0 | Free plan |
| Supabase | $0 | Free plan: small DB limits and the project pauses after a week of inactivity; acceptable for development |
| Vercel | $0 | Hobby plan for previews. Hobby is non-commercial, so production must move to Pro |
| Local Supabase (Docker) | $0 | |
| Model evaluation (P5) | ≈ $20–80 one-off | ~600 items × 4–6 models × a few thousand tokens each, plus re-runs. Budget to be approved |
| Embeddings for initial corpus | < $5 | Tens of millions of tokens at small-model embedding prices; or $0 with an open model run locally |
| Tutor/RAG development calls | ≈ $10–30/month | With caching and small models in dev |
| GPU (fine-tuning, optional) | $0 until justified | If approved later: hours on a rented GPU, ~$1–3/hour class |
| **Total** | **≈ $0 fixed + $30–100 usage over the build** | |

### 3.2 Beta / production (monthly)

| Item | Cost |
|---|---|
| Supabase Pro | ≈ $25 + compute/usage add-ons |
| Vercel Pro | ≈ $20 per member seat |
| Domain | ≈ ₹1,000/year |
| Transactional email (Supabase's built-in sender is rate-limited; a provider such as Resend/SES free tier) | $0 at beta scale |
| Error tracking (free tier) | $0 |
| **Fixed** | **≈ $45–60/month** |

### 3.3 AI cost per active student (illustrative)

Assumptions to be replaced with measured numbers in P5: tutor answer ≈ 3k
input + 0.8k output tokens; small model ≈ $1 / $5 per million in/out;
strong model ≈ $3 / $15 per million in/out; 70 % routed to small model;
50 tutor answers per active student per month; 30 % cache hit rate.

- Small-model answer ≈ $0.007; strong-model answer ≈ $0.021
- Blended ≈ $0.011 per answer → ≈ $0.56 per student per month before cache
- With 30 % cache hits ≈ **$0.40 per active student per month (≈ ₹34)**

Implication: ads revenue per Indian student is likely lower than this, so
quotas, caching, routing and serving verified bank solutions without a
model call are business-critical, and freemium should be considered
(open question 4 in PRODUCT_SPECIFICATION).

### 3.4 Scaling (rough)

| Active students | Fixed infra | AI (at $0.40) | Total/month |
|---|---|---|---|
| 1,000 | ~$60 | ~$400 | ~$460 |
| 10,000 | ~$150 (larger DB compute) | ~$4,000 | ~$4,150 |
| 100,000 | ~$800+ | ~$40,000 | at this scale self-hosted open-weight models or fine-tuned small models become worth evaluating |
