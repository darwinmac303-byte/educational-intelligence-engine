# Development Roadmap

Status of each phase is tracked in `PROGRESS.md`. The owner reviews at the
end of every phase. A phase starts only when its dependencies are done.

## 0. Current phases (owner directive, 2026-12-02)

The owner replaced the phase order with six build-first phases. The P0–P13
detail below still describes the work; this table says where it now sits.

| New phase | Covers (old phases) |
|---|---|
| 1 Foundation and infrastructure | P1, P2, the schema and APIs of P3 and P4, storage, RLS |
| 2 Educational platform | P8, P9, P10 (dashboard, track selection, navigation, practice, timed exams, mocks, analytics, recommendations) |
| 3 EIE Intelligence Engine | P6, P7 and the AI parts of P9 (model integration, verification, difficulty, weakness detection) |
| 4 Model evaluation, training and optimisation | P5 and Phase 0.5-C to 0.5-E; fine-tuning only where justified; no foundation model from scratch |
| 5 Testing and improvement | P12, plus continuous testing in every phase |
| 6 Deployment and scaling | P13 and later scaling |

EIE-Bench grows alongside these phases and does not block platform work.

### 0.1 Phase 1 intelligence milestones (owner-approved order, 2026-12-03)

The owner approved the integrated EIE-01..EIE-06 architecture (ADR-030) and
the build order P1-M1 → P1-M8: contracts and knowledge schemas; EIE-01
understanding; EIE-03 solver core; EIE-04 verifier battery; EIE-05
explanations; EIE-06 complexity; EIE-02 integration; coverage and checkpoint.
Scope, gates and checklist: `docs/PHASE1_APPROVAL.md`. Standing
authorization (2026-12-03): the milestones run in order without routine
approval stops; qualifying internal PRs are self-merged (§0 there).

### 0.2 Proposed next stage (2026-12-04, PROPOSED, NOT APPROVED)

Phase 1 engineering closed on 2026-12-04 with no release gate met. The
proposed next stage, "Stage E — Evidence and integration", is in
`docs/phase1/PHASE1_CLOSURE.md` Part D. It does not change the six-phase
order above; it draws on Phases 2 and 3. Reviewer tooling first, then
internal engine integration behind release flags, a track-configuration
model for the four current tracks (Proposed ADR first) (future exams such as CBSE 8–10, IIT
Foundation, NIFT and Olympiads become new configuration records later), and
coverage targeted at the first review round. It does not implement new
tracks, adaptive learning or any model.

### 0.3 Platform track (owner direction, 2026-12-05)

The owner authorised admin dashboard foundations, student UI foundations,
navigation, schema proposals, role and permission architecture, content
ingestion interfaces and synthetic demonstration data, with no real
students, no public registration, no deployment, no external AI and ₹0.
Milestones PF-0 to PF-9, their dependencies and the features blocked by
pending decisions are in `docs/architecture/PLATFORM_ARCHITECTURE.md` §6.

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

### P0.5 — AI feasibility & evaluation validation
Added 2026-12-01 when the owner approved revision 2 of the Phase 0.5 plan
**for milestone 0.5-A only**. Each milestone has its own owner checkpoint;
nothing in a later milestone starts without its own approval.

| Milestone | Scope | Status |
|---|---|---|
| 0.5-A Evaluation infrastructure | Provider-independent harness in `eval/`, synthetic items and mock providers only, ₹0 (`docs/eval/`) | **Approved 2026-12-01; implemented and tested; merged 2026-12-01 (PR #4, merge commit `1401f19`)** |
| 0.5-B Benchmark preparation | Syllabus maps, blueprint, original items, review workflow, rights policy; no paid API (`docs/eval/BENCHMARK_SPEC.md`) | **Approved in stages 2026-12-01** (decisions B1 to B12). Steps B-1 to B-4 implemented and tested 2026-12-02, PR awaiting the owner's review. Next, each after the owner's approval: map and blueprint confirmation, 8 calibration items, measured workload report, then the 160 items and the dry run |
| 0.5-C Pilot | 160 items (40 per track), real provider adapters, first paid API runs under a cap | Proposed, not approved |
| 0.5-D Pilot review | Pilot report, re-costing, scale decision | Proposed, not approved |
| 0.5-E Full experiments | Only if 0.5-D decides to scale | Proposed, not approved |

0.5-A and 0.5-B do not depend on each other. Phase 0.5 does not start Phase
1 and does not touch `src/`, Supabase or Vercel.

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
- Content pipeline stages ①–⑦ and the minimal review queue and screen
  (`CONTENT_PIPELINE.md`): licences, versions, review tasks and decisions,
  automated validation, duplicate detection, audit log.
- Build the EIE-Bench v1 tooling and item structure; the items' human-
  reviewed reference answers depend on reviewer staffing, which the owner
  handles separately and which does not block P1–P4 engineering.
Exit: approved questions queryable by track/concept/difficulty; answers
hidden by RLS.

### P5 — Foundation model evaluation
- `eval/` harness: provider-agnostic runner, automatic scoring, grading
  tools for reviewers, statistics and report (`AI_ARCHITECTURE.md` §3).
  Phase 5 builds on the harness from Phase 0.5-A (`docs/eval/HARNESS.md`)
  and adds what is still missing, such as reviewer grading tools.
- Run candidates on the eval set — **paid API usage; owner approves a
  budget first** (estimate in §3).
- Choose embedding model by retrieval recall; write ADR for model routing.
Exit: evaluation report (per track, subject, difficulty and question type,
with sample sizes and confidence intervals) + ADR with chosen models and
per-answer cost. Depends on EIE-Bench reference answers being reviewed.

### P6 — RAG & intelligence
- AI gateway, embedding job + cache, hybrid retrieval, reranking,
  retrieval eval in CI (offline fixtures).
- Verifier worker (SymPy/units; language per ADR-008, PROPOSED) and its
  hosting decision (ADR + cost).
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
- Stage A load test (local, free) of start, answer-save and submit paths.
Exit: no-data-loss tests (refresh, offline, double submit) pass.

### P9 — Analytics & recommendations
- Incremental stats on submit, difficulty-adjusted ability estimates with
  intervals, the weakness framework with evidence thresholds and confidence
  levels (`AI_ARCHITECTURE.md` §8), validated on simulated students;
  recommendations with evidence, from confirmed results only (preliminary
  results never drive recommendations automatically, APPROVED 2026-11-29).
Exit: dashboard metrics reproducible from raw responses.

### P10 — Frontend & student experience
- Dashboard, practice, exam UI, tutor UI, profile; mobile-first, a11y audit,
  performance budget.

### P11 — Admin dashboard
- Curriculum, content review, exam assembly, ads config, user support,
  audit views.

### P12 — Security, performance & QA
- OWASP review, RLS audit, full 2,000-user load test (`TESTING.md` §5;
  staging spend needs approval),
  accessibility audit, privacy/DPDP checklist, backup/restore drill.

### P13 — Deployment & controlled beta
- Separate production Supabase project, Vercel Pro, domain, monitoring,
  consent flows live, invite-only beta — **all require owner approval**.

## 3. Cost estimates

**All figures in this section are unverified planning estimates [E]**,
to be checked against official pricing pages (and recorded with link and
date as [V]) before any spend. USD unless noted; ₹ ≈ 85 per USD assumed.

### 3.1 Development (P1–P12)

| Item | Cost | Notes |
|---|---|---|
| GitHub | $0 | Free plan |
| Supabase | $0 | Free plan: small DB limits and the project pauses after a week of inactivity; acceptable for development |
| Vercel | $0 | Hobby plan for previews. Hobby is non-commercial, so production must move to Pro |
| Local Supabase (Docker) | $0 | |
| Model evaluation (P5) | ≈ $20–80 one-off | ~860 items (approved benchmark size) × 3 configurations (PROPOSED, NOT APPROVED; part of the evaluation methodology, not an approved benchmark requirement) × 4–6 models × a few thousand tokens each, plus re-runs. Budget to be approved |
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
| Staging for the 2,000-user load test (Phase 12, temporary) | A production-tier compute add-on for a few days; quoted and approved before use |
| **Fixed** | **≈ $45–60/month** |

### 3.3 AI cost per active student: assumptions and estimate

**Verification status: every figure in this section is an unverified
planning estimate.** No price below has been checked against a
provider's pricing page for this document, and no usage figure has been
measured. Prices are rounded to typical published levels for the model
classes, to show the shape of the cost. In Phase 5 each one will be
replaced by (a) a verified price with the source link and the date
checked, and (b) token counts measured on EIE-Bench. The table in §3.5
tracks that replacement.

Legend: **[E]** estimate or assumption, **[V]** verified (with source and
date). As of 2026-11-27 there are no [V] entries.

#### a) Usage assumptions per active student per month

An *active student* is one who signs in at least once in the month.

| Assumption | Base value | Basis |
|---|---|---|
| Tutor answers (each student message that gets a model answer) | 50 [E] | Roughly 3 study sessions a week with 4 questions each; to be measured in beta |
| Of which: explanations of a bank question already in our database | 40 % [E] | Students mostly ask about questions they just practised |
| Of which: free-form questions | 60 % [E] | |
| Exams, practice, dashboard | No model cost | Scoring and analytics run in the database |
| Question generation | Not per student | Content cost, budgeted separately |

#### b) Token assumptions per tutor answer

| Component | Tokens | Basis |
|---|---|---|
| System prompt and track rules | 600 [E] | Draft prompt size |
| Retrieved context (6 chunks × ~350) | 2,100 [E] | Retrieval design in `AI_ARCHITECTURE.md` §4 |
| Conversation summary | 150 [E] | |
| Student question | 150 [E] | |
| **Input total** | **≈ 3,000** [E] | |
| Output (steps + final answer) | **≈ 800** [E] | Typical worked solution; reasoning models may use more hidden "thinking" tokens, which are measured in Phase 5 |
| Query embedding | ≈ 50 [E] | Negligible cost |
| Classifier call (small model) | ≈ 400 in / 50 out [E] | Track/topic identification |

#### c) Price assumptions (USD per million tokens)

| Model class | Input | Output | Status |
|---|---|---|---|
| Small / fast model | $1 | $5 | [E] unverified |
| Strong reasoning model | $3 | $15 | [E] unverified |
| Embedding model | $0.02–0.15 | — | [E] unverified |
| Cached input (prompt caching) | often a large discount on input | — | [E] provider-dependent, not counted in the base case |

#### d) Per-answer cost from (b) and (c)

- Small model: 3,000 × $1/M + 800 × $5/M ≈ **$0.007** [E]
- Strong model: 3,000 × $3/M + 800 × $15/M ≈ **$0.021** [E]
- Classifier call: ≈ $0.0007 [E], included as rounding

#### e) Routing, caching and retries

| Factor | Base | Basis |
|---|---|---|
| Share routed to the small model | 70 % [E] | Easy and medium questions, follow-ups, "simpler" requests |
| Response-cache hit rate | 30 % [E] | Bank-question explanations are reused across students; free-form questions rarely hit |
| Verifier-triggered regeneration | +10 % calls [E] | One retry when verification fails |
| Verifier compute (verifier worker; tooling per ADR-008, PROPOSED) | ≈ $0 marginal [E] | CPU-only, runs on worker hosting already budgeted |

Blended per answer = 0.7 × $0.007 + 0.3 × $0.021 ≈ $0.0112.
Per student = 50 answers × $0.0112 × (1 − 0.30 cache) × 1.10 retries ≈
**$0.43 per active student per month (≈ ₹37 at ₹85/USD)** [E] —
retained by the owner (2026-11-27) as a *provisional planning assumption*;
unverified until provider pricing, token consumption and infrastructure
usage are measured.

#### f) Sensitivity

| Scenario | Answers/mo | Small-model share | Cache hits | AI cost per student |
|---|---|---|---|---|
| Low | 20 | 80 % | 40 % | ≈ $0.13 (₹11) [E] |
| **Base** | **50** | **70 %** | **30 %** | **≈ $0.43 (₹37)** [E] |
| High (heavy user, JEE Advanced) | 150 | 50 % | 15 % | ≈ $1.96 (₹167) [E] |

The cost is most sensitive to the number of answers per student and the
routing share, so per-user daily quotas and a good router matter more than
small price differences between providers.

#### g) Infrastructure cost per student

Fixed beta infrastructure of ≈ $50/month [E] (§3.2) spread over 1,000
active students adds ≈ $0.05 per student. This falls as students grow,
until the database tier has to be upgraded.

**Base total ≈ $0.48 per active student per month (≈ ₹41) [E]** —
provisional planning assumption, unverified (same status as above). No
paid service is introduced without owner approval.

Implication: ads revenue per Indian student is likely lower than this,
so quotas, caching, routing, and serving reviewed bank solutions without a
model call are business-critical, and freemium should be considered
(open question 4 in `PRODUCT_SPECIFICATION.md`).

### 3.4 Scaling (rough, base case) [E]

| Active students | Fixed infra | AI (at $0.43) | Total/month |
|---|---|---|---|
| 1,000 | ~$60 | ~$430 | ~$490 |
| 10,000 | ~$150 (larger DB compute) | ~$4,300 | ~$4,450 |
| 100,000 | ~$800+ | ~$43,000 | at this scale, self-hosted open-weight or fine-tuned small models become worth evaluating |

### 3.5 Estimate-to-verified tracker

| Figure | Current status | Replaced by | When |
|---|---|---|---|
| Model prices (each candidate) | [E] | Official pricing page, link + date | Start of Phase 5 |
| Tokens per answer | [E] | Measured mean and p95 on EIE-Bench | Phase 5 |
| Routing share | [E] | Share of EIE-Bench cells the small model passes | Phase 5–6 |
| Cache hit rate | [E] | Measured in beta | Phase 13 |
| Answers per student | [E] | Measured in beta | Phase 13 |
| Supabase / Vercel plan prices | [E] | Official pricing pages, link + date | Before any upgrade request |
| Staging environment for the load test | [E] | Quote for the chosen tier, hours needed | Before Phase 12 |
