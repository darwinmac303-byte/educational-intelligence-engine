# Architecture Decision Records

Format: each ADR has Status (*Proposed*, *Accepted*, *Superseded*), Context,
Decision, Consequences. ADRs proposed in Phase 0 become *Accepted* when the
owner approves the Phase 0 PR.

---

## ADR-001 — Modular monolith on Next.js
**Status:** Proposed (2026-11-27)
**Context:** Small team, low budget, owner-preferred stack. Product has many
modules but no proven need for independent scaling.
**Decision:** One Next.js App Router application. Business logic only in a
`src/server/` service layer with module boundaries
(`SYSTEM_ARCHITECTURE.md` §4). Route handlers/server actions stay thin.
**Consequences:** One deploy, one codebase, cheap. Boundaries must be
enforced by convention and lint rules so modules can be extracted later.

## ADR-002 — Supabase Postgres as the single data store, including vectors
**Status:** Proposed
**Context:** Need relational data, auth, storage and vector search. Spec
asks to avoid unnecessary infrastructure.
**Decision:** Supabase Postgres with pgvector (HNSW), Postgres full-text
search and pg_trgm for hybrid retrieval; pg_cron and a jobs table for
background work.
**Consequences:** One system to secure and back up; transactional
consistency between content and embeddings. Revisit only if retrieval
latency/recall misses targets at real corpus size.

## ADR-003 — Supabase Auth with SSR cookie sessions
**Status:** Proposed
**Decision:** Supabase Auth via `@supabase/ssr`; email+password first;
phone OTP later with a cost estimate.
**Consequences:** RLS can use `auth.uid()` directly. SMS cost deferred.

## ADR-004 — Defence-in-depth authorisation (service checks + RLS)
**Status:** Proposed
**Decision:** RLS enabled on every table at creation; service-role client
confined to `src/server/` and used only for listed system operations.
**Consequences:** Slightly more migration work; a bug in app code cannot
leak another student's data.

## ADR-005 — Exam data is data, not code
**Status:** Proposed
**Decision:** Exam patterns, sections and marking schemes are database rows
with source references and effective dates. Attempts freeze their questions
and marking rules at start.
**Consequences:** Annual NTA/CBSE changes are content updates; historical
results stay correct after rule changes.

## ADR-006 — Exam answer persistence: idempotent upserts + client queue + server clock
**Status:** Proposed
**Decision:** Per-question upsert with client sequence numbers, local
IndexedDB queue with retry, server-authoritative deadline, transactional
idempotent submit in a Postgres function, cron auto-submit.
**Consequences:** No lost answers on refresh or network loss; slightly more
client complexity.

## ADR-007 — Provider-agnostic AI gateway; no model chosen yet
**Status:** Proposed
**Decision:** All model calls via `src/server/ai` gateway (generate,
stream, embed, rerank) with routing, caching and metering. Model selection
deferred to Phase 5 evaluation on our own question set.
**Consequences:** Can switch or mix providers; avoids lock-in from an early
benchmark-driven choice.

## ADR-008 — Python only for offline evaluation and verification workers
**Status:** Proposed
**Context:** SymPy and the scientific Python ecosystem are the best tools
for symbolic/numeric verification; the app stack is TypeScript.
**Decision:** TypeScript for the product. Python allowed in `eval/` and
`workers/` (verifier, ingestion), communicating via the jobs table or a
small internal HTTP endpoint.
**Consequences:** Two languages, but each where it is strongest. Worker
hosting decided in Phase 6 with a cost estimate.

## ADR-009 — Structure-aware chunking and content-hash caching
**Status:** Proposed
**Decision:** Chunk by concept/definition/formula/example; every chunk and
embedding keyed by content hash and model name; never re-embed unchanged
content.

## ADR-010 — Bayesian mastery with minimum-evidence thresholds
**Status:** Proposed
**Decision:** Difficulty-adjusted Bayesian ability estimates with
credible intervals, combining accuracy, attempt count, difficulty, time,
consistency and trend; minimum-evidence thresholds and four confidence
levels; labels only at Moderate or High (`AI_ARCHITECTURE.md` §8). Rasch/
IRT once items have ≥ 100 responses. *(Expanded 2026-11-27 after owner
review.)*
**Consequences:** No strong conclusions from small samples; honest empty
states.

## ADR-011 — Ads as an isolated, flag-controlled module
**Status:** Proposed
**Decision:** `ads` module renders only in allowed contexts checked server
side; mandatory global and per-placement kill switches. Owner policy
(2026-11-27): ads allowed only on the dashboard and curriculum browsing;
none in lessons, tutor, practice, before full-length mocks, or during any
exam; a limited pre-test placement for chapter/subject tests exists but
is off until the owner enables it; all other pages have no ads until
decided. No ad code is loaded on learning, practice or exam routes.
Contextual-only ads for minors and unknown ages; no targeting based on
performance or any academic data (`PRODUCT_SPECIFICATION.md` §4.8).
*(Revised 2026-11-27 after owner decision.)*
**Consequences:** Lower ad yield; protects learning experience and legal
position.

## ADR-012 — Testing toolchain
**Status:** Proposed
**Decision:** Vitest, Playwright, pgTAP via Supabase CLI, offline eval
fixtures for AI in CI (no paid calls in CI).

## ADR-013 — Discard earlier Python skeleton direction
**Status:** Proposed
**Context:** The repo was initialised with a Python `.gitignore`, and an
earlier thread was briefly asked to scaffold Python.
**Decision:** The product is Node/TypeScript per the owner's spec; the
`.gitignore` is replaced with a Node/Next.js one (keeping Python entries for
`eval/` and `workers/`).

## ADR-014 — EIE-Bench: our own benchmark decides the model
**Status:** Proposed (2026-11-27, after owner review)
**Context:** Public leaderboards do not reflect CBSE/JEE/NEET syllabus,
notation, or explanation quality, and may be contaminated.
**Decision:** Build EIE-Bench v1 (≈ 860 items across the four tracks, with
human-reviewed reference answers, a 30/70 dev/test split and leakage
controls). Measure mathematical correctness, scientific reasoning,
explanation quality, hallucination, curriculum alignment, latency and
cost with defined methods and statistics; choose per track/subject the
cheapest configuration that meets the thresholds
(`AI_ARCHITECTURE.md` §3).
Results are reported per track, subject, difficulty and question type.
The ≤ 0.5 % verified-answer error rate is an engineering target reported
with `n` and a 95 % interval, never a guarantee.
**Status update:** benchmark size approved by the owner, 2026-11-27.
**Consequences:** Needs ≈ 1,700 reviewer item-reviews before Phase 5 can
finish (reviewer staffing is handled separately by the owner and does not
block Phases 1–4); gives a regression suite for every later change.

## ADR-015 — Formal content pipeline with immutable origin and separation of duties
**Status:** Proposed (2026-11-27)
**Decision:** Seven-stage pipeline (`CONTENT_PIPELINE.md`) with four
permanent origin classes, rights clearance before review, blind-solve
review, two approvals for AI-generated items, immutable versions, and an
append-only hash-chained audit log. Rules enforced in the database
(constraints, triggers, security-definer functions), not only in the UI.
**Consequences:** Slower publishing; much lower risk of wrong answers,
copyright problems, or AI content being passed off as official.

## ADR-016 — Capacity is measured, not assumed
**Status:** Proposed (2026-11-27)
**Decision:** 2,000 concurrent exam-takers is a design and test objective
(approved by the owner 2026-11-27) with explicit acceptance criteria
(`TESTING.md` §5). Zero lost answers, idempotent saves, exactly-once
submission and reliable recovery after network interruptions are critical
criteria that cannot be traded off. Open-source k6, free
local Stage A in Phase 8, approved temporary staging Stage B in Phase 12.
**Consequences:** No capacity claim in marketing or docs until a report
exists.

## ADR-017 — Cost figures carry their verification status
**Status:** Proposed (2026-11-27)
**Decision:** Every cost figure is marked [E] estimate or [V] verified (with
source link and date). Estimates are replaced by verified prices and
measured usage at defined points (`DEVELOPMENT_ROADMAP.md` §3.5).
