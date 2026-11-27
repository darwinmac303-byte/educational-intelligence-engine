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
**Decision:** Beta-binomial mastery with credible intervals; "weak" only
above a minimum sample size (`AI_ARCHITECTURE.md` §8). IRT later.
**Consequences:** No strong conclusions from small samples; honest empty
states.

## ADR-011 — Ads as an isolated, flag-controlled module
**Status:** Proposed
**Decision:** `ads` module renders only in allowed contexts checked server
side; global kill switch; never during active exam or tutor session; no
behavioural targeting of minors (DPDP).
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
