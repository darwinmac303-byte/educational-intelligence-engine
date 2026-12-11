# Architecture Decision Records

Format: each ADR has Status (*Proposed*, *Accepted*, *Superseded*), Context,
Decision, Consequences.

**Acceptance rule (APPROVED by the owner, 2026-11-28):** an ADR becomes
*Accepted* only through explicit owner approval of that ADR by its
individual number. Approving or merging the Phase 0 PR does **not** accept
any ADR. As of 2026-11-28 no ADR was Accepted; for the current status see
the acceptance register below. Where
the owner has approved a principle or a product requirement that an ADR
implements, the ADR says so, but the ADR itself stays Proposed until
accepted by number.

**Acceptance register (updated 2026-12-03).** On 2026-11-29 the owner
explicitly accepted six ADRs, each by its individual number. On 2026-12-01
the owner accepted ADR-008 for `eval/` only (see ADR-008 for the exact
scope). Each accepted
ADR covers the decision as written below, which matches the wording the
owner reviewed in the Phase 0 final review package (2026-11-28). Accepting
an ADR does not by itself authorise starting a phase, adding dependencies,
connecting services or spending money; those still need the owner's
explicit go-ahead.

| ADR | Status | Date | Approval |
|---|---|---|---|
| ADR-001 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-002 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-003 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-004 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-012 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-013 | **Accepted** | 2026-11-29 | Owner, explicit approval by number |
| ADR-008 | **Accepted for `eval/` only**; Proposed for `workers/` and everything else | 2026-12-01 | Owner, explicit approval by number, limited to `eval/` (Phase 0.5 decision A1) |
| ADR-017 | Proposed, **NOT APPROVED** | 2026-11-29 | Owner asked for its full explanation first |
| ADR-018 | Proposed | 2026-12-01 | Owner asked for it to be added as Proposed, not Accepted |
| ADR-019 | Proposed | 2026-12-02 | Added with Phase 0.5-B (B-1 to B-4); not accepted |
| ADR-020 | Proposed | 2026-12-02 | Phase 1 toolchain record; not accepted |
| ADR-021 | Proposed | 2026-12-02 | Curriculum model (M2); not accepted |
| ADR-022 | Proposed | 2026-12-02 | Engine core: computation first (M3); not accepted |
| ADR-023 | Proposed | 2026-12-02 | Grading in the database (M5); not accepted |
| ADR-024 | Proposed | 2026-12-02 | Weakness detection rules (M6); not accepted |
| ADR-025 | Proposed | 2026-12-02 | Claude Code engineering environment; not accepted |
| ADR-026 | Proposed | 2026-12-02 | Knowledge infrastructure (content tiers, per-use licences); not accepted |
| ADR-027 | Proposed | 2026-12-03 | Classifier v3: concept cards, quantity features, subject stage, not-taught abstention; not accepted |
| ADR-028 | **Deferred** by the owner | 2026-12-03 | Free locally running embedding model for classification and retrieval; deferred 2026-12-03 until the non-embedding improvements are implemented and benchmarked; proposed again only with measured evidence of a meaningful gain; dependency NOT added |
| ADR-029 | Proposed; **direction set by the owner 2026-12-03**, dependency NOT approved; **215-problem comparison done in P1-M3, awaiting owner decision** | 2026-12-03 | In-house symbolic engine built (188/215, 0 wrong); nerdamer-prime alone 195/215 with 7 wrong; behind EIE checks 0 wrong. Not installed |
| ADR-030 | **Accepted** | 2026-12-03 | Owner, explicit acceptance by number (Phase 1 integrated architecture and build order P1-M1..P1-M8; docs/PHASE1_APPROVAL.md). P1-M3 adds an optional `equation` field to solution nodes (a formula solved for one of its inputs), within the accepted contract. P1-M4 adds two non-value check methods, `given_provenance` and `target_match`; the verified rule is unchanged |
| ADR-031 | Proposed | 2026-12-03 | Knowledge Layer format: canonical YAML in git, database mirror built by a checked generator; not accepted |
| ADR-032 | Proposed | 2026-12-04 | Formulas added to the library are not verified by EIE-04 until a human-reviewed held-out evaluation clears them (P1-M8: 19 formulas); conservative engineering default, owner may revise |
| ADR-033 | Accepted with conditions | 2026-12-05 | Exam configuration model; owner's seven conditions recorded in the ADR; no track becomes `active` without the owner |
| ADR-034 | Proposed | 2026-12-05 | Platform surfaces, admin permissions and student-data access; engineering default under the owner's 2026-12-05 authorisation of admin, student and permission foundations |
| ADR-005 to ADR-007, ADR-009 to ADR-011, ADR-014 to ADR-016 | Proposed | — | Not accepted |

---

## ADR-001 — Modular monolith on Next.js
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-001 by
number). Proposed 2026-11-27.
**Context:** Small team, low budget, owner-preferred stack. Product has many
modules but no proven need for independent scaling.
**Decision:** One Next.js App Router application. All business logic lives
in a `src/server/<module>/` service layer with module boundaries
(`SYSTEM_ARCHITECTURE.md` §4). Route handlers, server actions and
components only call the service layer. Modules talk to each other only
through each module's public entry point, enforced by ESLint import rules.
Heavy or long-running work goes to background jobs, never to request
handlers.
**Alternatives rejected:** microservices from day one (operational cost,
no proven need); a separate API server such as NestJS/Express (second
deployable, duplicated auth); business logic in the client and database
only (rules scatter, hard to test and secure).
**Consequences:** One deploy, one codebase, cheap. Boundaries must be
enforced by convention and lint rules so modules can be extracted later.

## ADR-002 — Supabase Postgres as the single data store, including vectors
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-002 by
number). Proposed 2026-11-27.
**Context:** Need relational data, auth, storage and vector search. Spec
asks to avoid unnecessary infrastructure.
**Decision:** Supabase Postgres with pgvector (HNSW), Postgres full-text
search and pg_trgm for hybrid retrieval (combined by reciprocal-rank
fusion); pg_cron and a jobs table for background work; the Supabase
connection pooler for serverless connections. The schema changes only
through migrations.
**Alternatives rejected:** a dedicated vector database (extra cost and a
sync problem); a separate queue such as Redis or SQS (extra
infrastructure); Elasticsearch/OpenSearch (heavy and costly); another
Postgres host (loses integrated Auth, Storage and RLS tooling).
**Consequences:** One system to secure and back up; transactional
consistency between content and embeddings. Revisit only if retrieval
latency/recall misses targets at real corpus size. Connecting the owner's
existing Supabase project remains a separate owner approval (Phase 2).

## ADR-003 — Supabase Auth with SSR cookie sessions
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-003 by
number). Proposed 2026-11-27.
**Decision:** Supabase Auth via `@supabase/ssr`, with HTTP-only, Secure,
SameSite cookies and session refresh in middleware. Email + password at
launch; email verification required before exam or tutor access; MFA
required for admin and reviewer accounts. Profiles live in `profiles`,
linked to `auth.users`. Phone OTP is **not** part of this decision: it
remains OPEN (`PRODUCT_SPECIFICATION.md` §7 Q6) and needs a cost estimate.
**Alternatives rejected:** Auth.js/NextAuth (separate user store, no native
`auth.uid()` in RLS); Clerk or Auth0 (paid per user, extra vendor);
Firebase Auth (second vendor, awkward with RLS); custom auth (security
risk).
**Consequences:** RLS can use `auth.uid()` directly. A transactional email
provider is needed before beta (cost estimate and owner approval at that
time). SMS cost deferred.
**Note (2026-12-02, owner directive):** the owner's 2026-12-02 execution
directive lists "Authentication and Google SSO" in Phase 1. Google sign-in
is added through Supabase Auth's built-in Google provider (OAuth 2.0 with
PKCE), alongside email + password; no new vendor or paid service. It needs
a free Google Cloud OAuth client created by the owner; its id and secret
live only in environment variables. The accepted decision above is
otherwise unchanged.

## ADR-004 — Defence-in-depth authorisation (service checks + RLS)
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-004 by
number). Proposed 2026-11-27.
**Decision:** RLS enabled on every table that holds user data, in the same
migration that creates it; policies use `(select auth.uid())` and indexed
`user_id` columns; roles come from `user_roles` via a security-definer
`has_role()` with a pinned `search_path`. The service layer also checks
permissions and validates input with Zod. The service-role client is
confined to `src/server/` and used only for listed system operations
(scoring, auto-submit, jobs). A CI test fails if any public table has RLS
disabled; pgTAP tests prove one student cannot read another's data.
**Alternatives rejected:** application checks only (single point of
failure); RLS only (no validation layer, poor errors); a separate
authorisation service such as OPA or Cerbos (unnecessary at this size).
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
**Status:** **Accepted for `eval/` only** (2026-12-01, explicit owner
approval, Phase 0.5 decision A1). For `workers/` and every other component
it remains **Proposed, NOT APPROVED**.
**Owner decision (2026-12-01), verbatim:** "Approve Python 3.12 for the
evaluation harness inside eval/ only. Accept ADR-008 for eval/ only. This
does NOT approve Python for workers/ or any other application component.
The main application remains TypeScript/Next.js."
**Context:** SymPy and the scientific Python ecosystem are the best tools
for symbolic/numeric verification; the app stack is TypeScript.
**Owner status (2026-11-28, superseded for `eval/` on 2026-12-01):** NOT
APPROVED yet; the owner asked for the full explanation first.
**Decision (accepted for `eval/` only; the `workers/` part is still proposed):** TypeScript for the whole product (app, service
layer, database access). Python only in two isolated places:
`eval/` (offline model and retrieval evaluation, never deployed) and
`workers/` (the computational verifier, and possibly ingestion). Workers
never talk to students directly; they take jobs from the Postgres `jobs`
table (or a small internal, authenticated HTTP endpoint) and write results
back. Python code never holds the service-role key in a browser-facing
place and is never imported by the Next.js app.
**Alternatives considered:**
1. *TypeScript only* — e.g. JavaScript computer-algebra libraries
   (Math.js, Nerdamer, Algebrite) plus custom unit checks. One language,
   simpler deployment; but these libraries are far less complete and less
   proven for symbolic algebra, calculus, equation solving and units than
   SymPy/NumPy/Pint, which raises the risk of wrong "verified" labels.
2. *Hosted computation API* (e.g. a commercial maths engine). Strong
   coverage; but a paid service per call, an external dependency, and
   student questions leave our infrastructure.
3. *Model tool-use only* (let the LLM run code in a provider sandbox).
   Little to build; but verification would depend on the same provider as
   the answer, costs rise, and results are harder to reproduce and audit.
4. *Python for the whole backend.* Rejected: contradicts the approved
   Next.js/TypeScript stack.
**Implications:** Database — none beyond the `jobs` table and result
columns already designed. AI — enables the "computed" confidence class
and the verifier step of the tutor and question validation; without it,
more answers stay "unverified". Scalability — verification runs
asynchronously off the request path and scales by adding workers.
Security — the verifier executes model-produced expressions, so it must
run sandboxed (no network, CPU/time/memory limits) and never executes
student-supplied code. Cost — needs a small always-available worker host
from Phase 6 (estimate and approval at that time); evaluation runs
locally for free. Operations — two toolchains, two dependency sets to
patch, two test runners.
**Required before:** Phase 5 (evaluation harness) and Phase 6 (verifier).
Not needed for Phases 1–4.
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
**Owner status:** only the chapter-level evidence threshold (about 15
distinct questions across 3 sessions, APPROVED 2026-11-27), the session
definition (APPROVED 2026-11-28) and preliminary "lowest so far" chapters
(APPROVED 2026-11-29) are approved. On 2026-11-29 the owner also approved:
the architectural direction of a separate `study_sessions` record (exact
schema PROPOSED, finalised before Phase 8); keeping preliminary results
separate from confirmed weaknesses; and that preliminary results never
automatically drive study recommendations. The five-answer preliminary
minimum and its safeguards stay OPEN (before Phase 9). All other
thresholds, spans and cut-offs are proposals. The ADR itself remains
Proposed.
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
**Owner status:** the placement policy, no performance-based targeting,
restrictions for minors and unknown ages, and the mandatory global and
per-placement kill switches are APPROVED product requirements. The
mechanisms (switches defaulting to off, contextual-only ads for minors,
slot limits, caps, blocked categories) are proposals. The ADR itself
remains Proposed.
**Consequences:** Lower ad yield; protects learning experience and legal
position.

## ADR-012 — Testing toolchain
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-012 by
number). Proposed 2026-11-27.
**Decision:** Vitest (unit/integration), Playwright (E2E), pgTAP via the
Supabase CLI (database/RLS), open-source k6 (load), recorded AI fixtures
in CI (no paid model calls in CI), and GitHub Actions running typecheck,
lint, unit tests and build on every PR.
**Alternatives rejected:** Jest (slower, weaker ESM/TypeScript support);
Cypress (Playwright already available); paid load-testing services (cost);
app-level database tests only (cannot test RLS per role).
**Consequences:** Accepting this ADR does not authorise adding these
dependencies now. They are added in Phase 1, and only after the owner
starts Phase 1.

## ADR-013 — Discard earlier Python skeleton direction
**Status:** **Accepted** (2026-11-29, explicit owner approval of ADR-013 by
number). Proposed 2026-11-27.
**Context:** The repo was initialised with a Python `.gitignore`, and an
earlier thread was briefly asked to scaffold Python.
**Decision:** The product is Node/TypeScript per the owner's spec; the
`.gitignore` is replaced with a Node/Next.js one (keeping Python entries for
`eval/` and `workers/`).
**Consequences:** The kept Python ignore entries are harmless but depend on
ADR-008, which is NOT APPROVED; if ADR-008 is rejected, they are removed.
**Clarification (2026-12-01, added at the owner's request; the accepted
decision and consequence above are unchanged):** The consequence above was
written while ADR-008 was NOT APPROVED. On 2026-12-01 the owner accepted
ADR-008 for `eval/` only. Read together: the Python ignore entries now serve
`eval/`, where Python is approved, so they stay. For `workers/` they still
depend on ADR-008, which remains NOT APPROVED there. If ADR-008 is rejected
for `workers/`, only entries that serve `workers/` alone would be removed.
The product itself remains Node/TypeScript.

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
**Owner status (2026-11-28):** the pipeline and two independent approvals
for AI-generated items are approved requirements; the **principle** of
enforcing critical content-integrity and authorisation rules at the
database level, in addition to application validation, is APPROVED. The
ADR itself (including the boundaries below) remains Proposed.
**Decision:** Seven-stage pipeline (`CONTENT_PIPELINE.md`) with four
permanent origin classes, rights clearance before review, two approvals
for AI-generated items, immutable versions, and an append-only audit log
(blind-solve review and hash chaining are proposals).
**Implementation boundaries (proposed):**
- *Enforced in the database* (cannot be bypassed by any app bug):
  `origin` cannot change after insert (trigger); `official_exam_ref` only
  with `origin='official_exam'` (CHECK); publication requires
  `rights_status='cleared'` and, for `ai_generated`, two `approve`
  decisions by two different users, neither the author (trigger on the
  state change); a reviewer cannot record a decision on their own item
  (trigger); students can read only `published` content and never read
  answer keys during an attempt (RLS); `review_decisions`,
  `content_versions` and `audit_log` are append-only (no UPDATE/DELETE
  grants); state changes only through security-definer workflow functions
  with pinned `search_path`; role checks via `has_role()`.
- *Enforced in the application service layer* (with the database as
  backstop): input validation (Zod), checklist completeness, reason codes,
  queue assignment and reviewer qualification matching, licence-expiry
  scheduling, notifications, rendering checks, duplicate and similarity
  scoring, verifier calls.
- *Left to process and people:* the quality of a review, rights
  decisions requiring legal judgement, reviewer staffing.
- *Not enforced in the database:* anything requiring external calls or
  heavy computation (model re-solve, embeddings), to keep transactions
  short.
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
**Owner status (2026-11-29):** NOT APPROVED. The owner asked for its
complete decision wording, alternatives, dependencies and implications
for separate review. Until then the [E]/[V] labels in these documents are
a documentation practice, not an accepted decision.
**Decision:** Every cost figure is marked [E] estimate or [V] verified (with
source link and date). Estimates are replaced by verified prices and
measured usage at defined points (`DEVELOPMENT_ROADMAP.md` §3.5).

## ADR-018 — Provider-independent evaluation harness
**Status:** Proposed (2026-12-01). The owner asked for this ADR to be added
as Proposed, not Accepted. The harness it describes was built in Phase
0.5-A under the owner's approval of that milestone; accepting the ADR is a
separate decision.
**Context:** Phase 5 must choose models by measuring them on EIE-Bench, per
track, with defensible statistics and costs (ADR-014, `AI_ARCHITECTURE.md`
§3). The measurement tool has to exist, and be trusted, before any paid
model call, and it must not favour any provider.
**Decision:** An offline Python 3.12 harness in `eval/` (ADR-008, accepted
for `eval/` only), documented in `docs/eval/`:
1. One provider interface with normalised usage (output tokens exclude
   reasoning tokens, which are counted separately) and timing. The core
   imports no provider SDK; adapters register themselves. Answer keys are
   given only to the mock provider.
2. Reproducible runs: a YAML config with a hash; a manifest with input
   hashes, versions and git commit; append-only JSONL results; resume never
   calls an item twice.
3. Costs in `Decimal` from a price file in which every price carries its
   source, date and status (mock, estimate or verified). Mock prices are
   refused for real providers. A spend meter reserves the worst case before
   each call and stops before the cap.
4. Automatic scoring per question type with each track's own marking
   scheme from a data file; unparseable answers counted separately;
   descriptive answers go to human grading.
5. Verifier v0 returning verified, mismatch or not checkable, which never
   executes model output.
6. Reports per track (never pooled), per subject, difficulty and type, each
   figure with `n` and Wilson and Clopper–Pearson intervals.
**Alternatives considered:** a third-party evaluation framework (adds a
large dependency and its own provider clients, and makes per-track marking
and cost controls harder to audit); writing the harness in TypeScript
(possible, but the symbolic and unit checks need SymPy and Pint; see
ADR-008); provider-hosted evaluation tools (tie the measurement to one
provider).
**Dependencies (approved by the owner on 2026-12-01, decision A2; free and
open source; installed in `eval/` only, never in the application):**
pydantic (schemas and validation), PyYAML (config and item files, safe
loader only), numpy (bootstrap resampling), scipy (exact intervals and
binomial tests), sympy (symbolic equivalence), Pint (units). Development
only: pytest and pytest-cov (tests and the 90 % coverage gate), ruff (lint
and format), mypy (strict type checks). Exact versions, including the
packages they pull in, are pinned in `eval/requirements.lock`. ADR-012
names Vitest for application tests; pytest is used only for `eval/`.
**CI (approved by the owner on 2026-12-01, decision A3):**
`.github/workflows/eval.yml` runs lint, type checks and the eval tests on
standard GitHub-hosted `ubuntu-latest` runners, only when `eval/`,
`docs/eval/` or the workflow itself changes. It has read-only repository
permissions, uses no secrets, and makes no model calls.
**Consequences:** Phase 5 builds on this harness instead of starting one.
Adding a real provider (Phase 0.5-C onwards, each with its own approval)
means one adapter file, with no change to the runner, scorers or reports.
Two toolchains exist in the repository (ADR-008).

## ADR-019 — EIE-Bench v1 structure, splits and contamination policy
**Status:** Proposed (2026-12-02). Added with the Phase 0.5-B work (steps B-1
to B-4). The owner's decisions B1 to B12 of 2026-12-01, which this ADR
records, were approved as decisions on the 0.5-B plan; accepting the ADR
itself is a separate decision by number.
**Context:** ADR-014 makes EIE-Bench decide which models EIE uses, and
ADR-018 built the harness that runs it. Before any real item is written, the
benchmark needs a fixed structure, a link to the official syllabi, a
reviewed coverage plan, and controls that keep its items out of model
training data and out of this repository.
**Decision:** As documented in `docs/eval/BENCHMARK_SPEC.md` and the
documents it links:
1. **Item schema v2** (`ITEM_SCHEMA.md`): adds sets, families, a syllabus
   reference into an official map, pattern and marking references, skill,
   expected solving time, a required reference solution, exact forms for
   numeric and integer keys, marking points, matching lists, author
   declarations (`originality_declaration: true`, `ai_assistance: none`),
   a rights register id, blind-review records and contamination evidence.
   Nothing from v1 is removed; a v1 file is refused with a clear message.
2. **Official syllabus maps** (`SYLLABUS_MAPS.md`) built only from official
   documents, each source cited with URL and SHA-256, never copied in; used
   for real items only once the owner confirms them.
3. **Blueprints** (`BLUEPRINT.md`) generated from a reviewed spec and the
   maps: controlled rounding of difficulty, question types from the official
   patterns, and a seeded chapter draw with caps; chapter swaps need a
   written reason.
4. **A private item store** under the owner's control (B4). Real items,
   keys, solutions, review forms and the rights register never enter this
   repository or Claude's workspace; the tools refuse a store inside the
   repository, a test fails if a real item file or store canary is
   committed, and reports carry ids, codes and counts only.
5. **Splits** (`SPLITS_AND_CONTAMINATION.md`): `train` holds calibration
   items only and is never scored; the pilot is `dev`; `test` is written
   fresh in 0.5-E. Splits follow the store folder and whole families.
6. **Contamination controls**: original writing, exact and near-duplicate
   search with the standard library (threshold proposed, tuned on the
   calibration items), a recorded manual web check, a canary per store, an
   exposure log, and app separation.
7. **Review for EIE-Bench only** (B12, `REVIEW_WORKFLOW.md`): two independent
   blind reviewers and an independent adjudicator; freezing writes a
   manifest the owner signs. The app's content pipeline is unchanged.
**Alternatives considered:** keeping items in this repository behind access
rules (one mistaken push would leak them for good); embedding-based
near-duplicate search (needs a model and a dependency, and sends item text to
it); assigning splits by hand (open to bias); a single reviewer (cannot catch
a wrong key reliably).
**Dependencies:** none new. Everything uses the ADR-018 dependencies and the
Python standard library. `pdftotext` was used once on a drafting machine to
read the official PDFs; it is not a project dependency.
**Consequences:** No real item can be run until it passes review and is
frozen. CBSE and JEE (Advanced) blueprints wait for their official
documents. Authoring, review and the pilot run each still need the owner's
approval.
## ADR-020 — Phase 1 application toolchain and dependencies
**Status:** Proposed (2026-12-02). Recorded under CLAUDE.md §3 ("adding any
dependency requires a line in DECISIONS.md"). Implements accepted ADR-001,
ADR-003 and ADR-012; it does not change them.
**Decision:** The application uses these free, open-source packages, pinned
by `package-lock.json`:
- Runtime: `next` 16 (App Router; its request hook is now called *proxy*,
  `src/proxy.ts`), `react`/`react-dom` 19, `@supabase/ssr` and
  `@supabase/supabase-js` (ADR-003), `zod` 4 (validation at trust
  boundaries), `server-only` (build error if server code reaches the
  browser).
- Development: `typescript` 5.9 (strict), `tailwindcss` 4 with
  `@tailwindcss/postcss`, `eslint` 9 with `eslint-config-next`, `prettier`,
  `vitest` (ADR-012), `@playwright/test` (ADR-012), and the `supabase` CLI
  (local stack, migrations, pgTAP via `supabase test db`, type generation),
  and `yaml` (reads the syllabus maps when building the curriculum seed; M2).
**Conventions:** services take a Supabase client acting as the user, so RLS
applies to every query; there is no service-role client until a listed
system operation needs one (ADR-004). Database types are generated from
the local schema into `src/lib/database.types.ts` and CI fails if they are
stale. Integration and E2E tests run only against a local stack.
**Alternatives considered:** Next.js 15 (older major; 16 is the current
release); Jest (rejected in ADR-012); hand-written database types (drift).
**Consequences:** One Node toolchain for the app, separate from the Python
toolchain in `eval/` (ADR-008).

## ADR-021 — Curriculum: shared catalogue plus per-version track syllabi
**Status:** Proposed (2026-12-02, Phase 1 milestone M2).
**Context:** The owner asked for Track → Class → Subject → Unit → Chapter →
Topic, separate track mappings, versions per exam cycle, shared subjects
without duplication, and room for more boards and an admin interface.
The official documents group content differently: CBSE lists chapters
under units by class; JEE (Main) and NEET list units only, with no class.
**Decision:**
1. A shared catalogue (`subjects`, `chapters`, `topics`) and a
   track-specific layer per syllabus version (`syllabus_versions` →
   `syllabus_units` → `chapter_track_map` → `topic_track_map`). Units belong
   to a version because each track groups chapters its own way.
2. A chapter is shared by two tracks only through an explicit mapping row;
   nothing is merged because names match. The seed shares no chapters.
3. Composite foreign keys keep a mapping's unit, version, subject, chapter
   and topic consistent. Every unit and chapter mapping cites its source
   and page; official sources need a URL, SHA-256 and retrieval date.
4. Versions are `draft` until the owner confirms them. A confirmed version
   is frozen by trigger; a corrected syllabus is a new version. One version
   per track is current. Each version lists its known gaps.
5. Everyone can read the curriculum; only `content_admin` and
   `super_admin` write it (RLS), and their writes are audited, so an admin
   interface can be added without schema changes.
6. The seed is generated from the source-cited syllabus maps that
   EIE-Bench also uses (`eval/syllabus/*.yaml`), so there is one extraction
   of each document.
**Consequences:** Cross-track sharing of chapters (for question reuse) is
a later curation step. Adding a board or track needs rows, not code.


## ADR-022 — Intelligence Engine core: computation first, model optional
**Status:** Proposed (2026-12-02, Phase 1 milestone M3).
**Context:** The owner asked for a real engine, not an LLM wrapper, and the
₹0 constraint means no paid model is connected.
**Decision:**
1. `src/server/engine/` is a separate module with one entry point
   (`index.ts`). It has no database handle and imports nothing from the
   platform; the platform calls it through `createEngine()`.
2. Answers are checked by computation: a safe expression parser (no
   `eval`), SI units with dimension checks, tolerances, integer rounding,
   and symbolic equivalence by evaluation at random points.
3. Questions may carry an executable reference solution (parameters and
   named steps). The engine recomputes the answer, and intake rejects a key
   that disagrees (`key_mismatch`).
4. Syllabus classification is BM25 over the official topic text plus a
   curated concept lexicon; it abstains or reports ambiguity rather than
   guess. Difficulty starts as a labelled heuristic and is replaced by a
   Rasch calibration once real responses exist.
5. A model provider is an interface (`SolverProvider`). The default is
   `NullProvider`; anything a provider returns is verified against the key
   and labelled `unverified` when it cannot be.
6. Synthetic fixture questions (origin `synthetic_fixture`) exist for
   local development only; the database prevents publishing them.
**Consequences:** No new dependencies. Questions without a reference
solution stay `unverified` until a reviewer checks them. Classification
quality is limited by lexical matching until an embedding model is
approved.

## ADR-023 — Attempts: grading in the database, marking as cited data
**Status:** Proposed (2026-12-02, Phase 1 milestone M5).
**Decision:**
1. Students never write attempt tables. `start_attempt`, `save_response`,
   `submit_attempt` and `attempt_review` are security definer functions
   that check ownership, attempt state, deadlines on server time (60 s
   grace) and `client_seq`.
2. The server normalises an answer with the engine (option labels, or a
   number converted to the answer's unit, with a dimension check), and SQL
   grades it against the hidden key. The key is never sent before grading,
   and grading does not use the service-role key.
3. Marking schemes are rows that cite their bulletin. A track with no
   official scheme (CBSE now, JEE Advanced) gets no exam mode; practice
   there uses `practice-default` (+1/0/0), shown as unofficial. An exam
   only includes question types the track's bulletin marks.
4. Practice reveals the key and explanation once an answer is checked and
   locks it. An exam reveals them only after submission.
5. Study sessions are derived from `answered_at` by analytics; no
   `study_sessions` table yet (its schema is still PROPOSED).
**Consequences:** Full-length mock blueprints (per-subject section counts)
are a later step; JEE Advanced partial marking needs a `partial_rule`
implementation when its documents are collected.

## ADR-024 — Weakness detection: implemented rules and provisional values
**Status:** Proposed (2026-12-02, Phase 1 milestone M6).
**Decision:** `src/server/engine/weakness.ts` implements AI_ARCHITECTURE §8
with these choices, each listed in `WEAKNESS_CONFIG.provisional` and
shown as provisional in the API and on the dashboard:
1. Approved rules are applied as written: sessions (§8.1, 30-minute gap on
   answer time, an exam is one session, an exam start or end closes a
   practice session), chapter minimums (15 items, 3 sessions; the span is
   OPEN and not applied), first attempts only, tracks never mixed,
   preliminary results shown separately and never used for recommendations.
2. Provisional: subject minimums, the preliminary minimum (5 items), the
   §8.5 confidence cut-offs, a 0.5-logit margin, per-track practice
   sessions.
3. Ability is a Rasch MAP estimate using each item's per-track difficulty
   label, with a normal prior centred on the student's own ability in the
   rest of the subject. A chapter is compared with the rest of its subject
   (leave-one-out). This replaces the beta-binomial in §8.3 because it
   adjusts for difficulty directly; the switch needs owner review.
4. No stats tables or recommendations yet; time-ratio qualifiers and
   trends wait for reference times and 14 days of data.
**Validation (§8.6, synthetic students, 200 students × 6 chapters):**
false positives at Moderate+ stay ≤ 5 % (about 1–3 %), but recall of
truly weak chapters at High is below the 70 % target until evidence is
large (see docs/EVALUATION_REPORT.md). The thresholds need owner review.

## ADR-025 — Claude Code engineering environment: skills, agents, hooks
**Status:** Proposed (2026-12-02). Requested by the owner (2026-12-02,
"Build a specialised Claude Code engineering environment").
**Context:** AI engineers work on EIE across many sessions. Rules written
only in prose are forgotten or applied inconsistently, and the owner should
not have to re-explain procedures or coordinate each task.
**Decision:**
1. Persistent rules stay in `CLAUDE.md`; reusable procedures are project
   skills (`.claude/skills/`, 15); independent roles are subagents
   (`.claude/agents/`, 12), chosen for independence of verification rather
   than one per topic, read-only unless their job is writing tests or reports,
   and `model: inherit` so none silently uses a costlier model.
2. Rules that can be checked mechanically are hooks (`.claude/settings.json`)
   whose logic lives in `scripts/guardrails/` and is unit-tested and run in CI
   (`guardrails.yml`): no merges, pushes to main, force pushes, deploys,
   hosted-Supabase commands, GPU/cloud instances or secret reads; asks before
   hosted model APIs; no secrets, private benchmark paths or hand edits of
   generated files and applied migrations; doc duties enforced at Stop.
3. Gates and tools are scripts (`scripts/dev/`): `check:quick`/`check:full`
   with an honest PASS/FAIL/SKIPPED report, `data:validate`, local-only DB
   lifecycle, a pinned Python 3.12 eval environment, engine-evaluation
   regression comparison, and a command-line answer verifier.
**Dependencies:** none added. Hooks and guardrails use Node built-ins; the
other scripts use packages already in `package.json` and `eval/requirements.lock`.
**Consequences:** hooks are guardrails, not a security boundary; branch
protection, the owner's merge, and keeping production credentials out of AI
sessions remain the real controls. Details: `docs/CLAUDE_CODE.md`.


## ADR-026 — Knowledge infrastructure: tiers, per-use licences, open-source extraction
**Status:** Proposed (2026-12-02).
**Context:** The owner asked for a legally compliant way to ingest
textbooks, modules, question banks and notes as EIE acquires rights, with
public, licensed, restricted and internal content kept apart, and nothing
unauthorised reaching question banks, training data or retrieval.
Research (`CONTENT_ACQUISITION.md`) found no large commercially usable
open corpus: OpenStax is now CC BY-NC-SA with an LLM-training restriction,
CK-12 and Khan Academy are non-commercial, NCERT asserts copyright.
**Decision:**
1. Every source has a tier (ceiling) and zero or more licences, each
   granting named uses. Permission = tier allows AND an active, in-date
   licence lists the use. Enforced in SQL (`source_permits`, triggers on
   documents and questions, `segments_for_use`) and mirrored in
   TypeScript for offline tools. Default is nothing.
2. The registry is a reviewed YAML file in the repository; the database
   mirrors it. Agreements are cited by private-store path and hash only.
3. Extraction uses free open-source command-line tools (Poppler, GPL;
   Tesseract, Apache-2.0) invoked with execFile; **no new npm
   dependency**. CI installs them from Ubuntu packages (free runners).
4. AI uses are separate grants: internal processing (`store`),
   `ai_retrieval`, `third_party_ai_processing` (inference by an external
   provider), `model_evaluation`, `ai_training`; `external_share` is
   redistribution only. Retrieval, evaluation or training through a
   hosted model also needs `third_party_ai_processing`. `ai_training` and
   `third_party_ai_processing` require a cited decision
   (`ai_decision_ref`); ownership never implies them
   (`AI_DATA_GOVERNANCE.md`, PROPOSED).
5. Extracted text stays out of git (`content/work/` ignored).
**Consequences:** Nothing third-party is usable until the owner records
rights decisions. Python OCR/layout tools (e.g. image-to-LaTeX models)
are not used: Python outside `eval/` is not approved and such models need
compute. Business logic for content lives in `src/server/content/`;
`workers/` is still not created.

## ADR-027 — Classifier v3: concept cards, quantity features, subject stage, not-taught abstention
**Status:** Proposed (2026-12-03). Implements the classifier improvement
steps 1–5 the owner approved on 2026-12-03.
**Context:** Diagnostics (EVALUATION_REPORT §7) showed the concept lexicon
was overfitted, syllabus topic text is too thin to separate adjacent
chapters, subject errors are about 45 % of errors, and topics or whole
subjects a track does not teach were placed confidently.
**Decision:**
1. Remove query expansion (the concept lexicon). BM25 over official
   syllabus text stays as a secondary signal.
2. Chapter knowledge lives in an EIE-authored, track-neutral concept library
   plus one concept card per chapter per track. Each track's cards are a
   separate table; a concept missing from a track's cards is "not taught
   there". The cards inherit the draft status of the syllabus maps.
3. Quantities are parsed with the engine's own unit parser and mapped by
   physical dimension to concepts; formula and symbol patterns are features.
4. The subject is decided first across all four subjects, then the chapter
   within it.
5. Abstentions carry a reason (`subject_not_in_track`, `not_in_track`,
   `weak_evidence`, `no_evidence`); hedges carry `close_runner_up` or
   `subject_unclear`.
6. No new dependency, no model, ₹0.
**Consequences:** Blind v3 chapter top-1 rose from 45–58 % to 66–71 % and
precision when confident from 66–73 % to 78–88 %, but the targets are not met
(EVALUATION_REPORT §8). Classifications remain suggestions for human
confirmation. The ingestion pipeline's `suggestChapter` still uses BM25 only;
moving it to v3 is a separate change because it alters stored metadata.

## ADR-028 — Free locally running embedding model (prepared, not adopted)
**Status:** **Deferred** by the owner (2026-12-03, Phase 1 decision 4):
first implement and benchmark the non-embedding improvements; propose
embeddings again only if measurable evidence shows a meaningful gain.
Originally Proposed (2026-12-03). Prepared because the owner authorised
the ADR; the owner said not to add the dependency until steps 1–5 were
evaluated. They now are (EVALUATION_REPORT §8). **Nothing is installed.**
**Context:** v3 puts the right chapter in the top 3 for 81–86 % of blind
items but at top-1 for only 66–71 %. The misses are mostly paraphrase and
everyday wording, where word overlap with syllabus text or concept terms
fails. A sentence-embedding model compares meaning, not words. Constraints:
₹0, no GPU (CLAUDE.md §5.11), no paid API, G-2 pending (no external model
processing of EIE-owned content), Python only in `eval/`.
**Options considered:**
| Option | Runs where | Cost | Fit |
|---|---|---|---|
| A. Hosted embedding API | Provider | Paid per call; sends content out (blocked by G-2) | Rejected for now |
| B. Small open model in Node via an ONNX runtime (e.g. Transformers.js) | Our server / CI, CPU | ₹0 | Preferred |
| C. Same model through Python | `eval/` only | ₹0 | Only for offline comparison; Python elsewhere is not approved |
**Proposed decision (option B):**
1. Candidate models, all small (about 20–120 M parameters), CPU-friendly
   and published under permissive licences according to their model
   cards: `bge-small-en-v1.5`, `all-MiniLM-L6-v2`, `multilingual-e5-small`
   (the last for future Hindi/Hinglish). The licence of the exact weights
   is re-checked from the model card before adoption and recorded here.
2. Weights are downloaded once, pinned by SHA-256, and stored outside git;
   no runtime download in production. One new npm dependency (the ONNX
   runtime wrapper) with its own line in this ADR.
3. Use: embed each concept card (concept name + terms) and each syllabus
   topic once, cached by content hash (CLAUDE.md §5.11: never re-embed
   unchanged content); at question time embed the stem and add the
   cosine similarity as a third signal next to concept evidence and BM25,
   or rerank the top 3. Only EIE-authored cards and official syllabus text
   are embedded; no third-party content.
4. Processing stays on EIE infrastructure; this is not external model
   processing. Whether running an embedding model over EIE-owned content
   counts as permitted internal processing under G-2 is for the owner to
   confirm before any non-synthetic content is embedded.
5. Judged on a new blind set (v4) written independently; adopted only if it
   raises blind chapter top-1 and precision without raising not-taught
   placements, at an acceptable latency on CPU (measured, not assumed).
**Consequences if accepted:** one dependency, roughly 30–130 MB of
weights, tens of milliseconds per question on CPU (to be measured). The
deterministic concept layer stays: it explains decisions and handles
not-taught abstention, which embeddings alone do not.

---

## ADR-029 — Symbolic algebra: open-source JavaScript library or in-house

**Status:** Proposed (2026-12-03). **No dependency is approved or added.**
**Owner direction (2026-12-03):** proceed with the in-house symbolic
interface and implementations; run the comparison on at least 200
problems during P1-M3; nerdamer-prime is the preferred candidate but not an
approved dependency; adopt it only if the larger evaluation supports it and
the verifier can independently catch incorrect results; do not install it
or any other unapproved dependency until then.

**Context.** EIE-03 (solving) and EIE-04 (verification) need symbolic work
for mathematics and for physics/chemistry derivations: simplification,
differentiation, integration, equation solving and limits. Today the engine
has units, numeric evaluation and numeric equivalence at sample points
(ADR-022), but no symbolic algebra, so calculus items abstain. Constraints:
₹0, TypeScript on our server (Python outside `eval/` not approved), licence
compatible with a closed-source product, and CLAUDE.md §5.6: a numerical
answer is verified by computation, not trusted.

**Evidence.** A 43-case smoke test, every answer checked numerically, in
`docs/research/cas-comparison/` (README, script, raw results). Summary:

| Option | Licence | Calculus (deriv. / indef. / def. / limits) | Solving | Equivalence (wrongly equal) | Speed (43 cases) | Size | Maintenance |
|---|---|---|---|---|---|---|---|
| A. mathjs | Apache-2.0 | 8/8, none, none, none | none | 2/8 (0) | 107 ms | 18 MB | Mature; symbolic part is narrow |
| B. nerdamer 2 | Apache-2.0 | 8/8, 10/10, 5/5, 3/4 | 8/8 | 6/8 (0) | 389 ms | 8.7 MB | Rewrite released 2026-11; licence changed; young |
| C. nerdamer-prime | MIT | 8/8, 9/10, 5/5, 3/4 | 8/8 | 8/8 (0)* | 191 ms | 3.1 MB | Maintained 1.x fork, one maintainer |
| D. algebrite | MIT | 8/8, 6/10, 1/5, none | 6/8 | 6/8 (0) | 1032 ms | 3.1 MB | No release since 2021 |
| E. compute-engine | MIT | 8/8, 10/10, 5/5, 4/4 | 8/8 | 4/8 (0) | 887 ms | 31 MB | Very active, pre-1.0, frequent change |
| F. In-house | ours | Derivatives: feasible (rule-based). Indefinite integrals: very costly to do well. Definite integrals: numeric quadrature is easy and sufficient for checking. Limits: numeric is feasible but not exact | Polynomials to degree 4 plus bracketed numeric roots: feasible; general symbolic solving: costly | Numeric equivalence already exists | Fast | Tiny | All on us |

\* nerdamer-prime accepted `log(x^2) = 2 log(x)`, which is true only for
x > 0. No option accepted a pair that is false everywhere.

Excluded: giac (GPL-3.0+, needs legal review for closed source), SymPy via
Pyodide (Python outside `eval/` not approved; heavy).

**Assessment by criterion.**

- *Accuracy.* B, C and E pass almost everything in the smoke test; D and A
  are not sufficient alone. 43 cases cannot separate B, C and E reliably.
- *Calculus support.* E is the broadest (only one with all limits); C and B
  close behind. F would be strong on derivatives only.
- *Equation solving.* B, C, E solved all eight; F would cover polynomials
  and numeric roots, which is most of the syllabus need.
- *Performance.* All are well under a second for the whole set on CPU; C
  is the fastest of the capable ones and the quickest to load.
- *Licence.* All of A–E are permissive (MIT or Apache-2.0; Apache needs
  its NOTICE kept). Compatible with a closed-source product.
- *Maintenance.* The risk differs: C has one maintainer and modest
  activity; E changes very often before 1.0; B has just been rewritten.
  F costs our own time, but nothing outside our control.

**Proposed decision (for the owner).** A hybrid behind one interface:

1. A `SymbolicEngine` interface in `src/server/engine/` with an in-house
   implementation of what is cheap and must be exact: parsing to our AST,
   differentiation, polynomial arithmetic and solving up to degree 4,
   numeric quadrature, numeric limits and the existing numeric equivalence.
2. One open-source library behind the same interface for indefinite
   integration, general simplification and symbolic solving. Preferred
   candidate: **nerdamer-prime** (MIT, smallest, fastest, strong on this
   test); runner-up **compute-engine** (broadest calculus, but larger and
   fast-moving). Pinned to an exact version, lockfile-checked, upgraded
   only through a PR that reruns the comparison.
3. Nothing a library returns is trusted on its own word: every symbolic
   result used for an answer is re-checked numerically by EIE-04 over the
   stated domain (including negative and boundary sample points). A
   library bug therefore causes an abstention, not a wrong answer shown as
   correct.
4. Before adoption, P1-M3 runs a larger comparison (at least 200 cases
   drawn from the syllabus areas of the pilot formula library, written by
   EIE, with independently verified answers), and this ADR is updated with
   those numbers.

**What the owner is asked to approve.** The hybrid approach and the
preferred candidate, or the in-house-only option (fewer capabilities:
calculus items needing indefinite integration would abstain). Until then
P1-M3 can build the interface and the in-house parts only.

**Consequences if accepted.** One runtime dependency of about 3 MB with two
small transitive dependencies; a licence line in this ADR; a regression
suite of symbolic cases in CI.

**P1-M3 evidence (2026-12-03, 215 problems).** Details and limits in
`docs/research/cas-comparison-p1m3/README.md`. Every answer checked
numerically with mathjs, independently of both engines; problems written
by Claude, not yet human-reviewed (engineering indicator only).

| | Correct | Wrong | Wrongly equal | Abstained |
|---|---|---|---|---|
| In-house (`src/server/engine/cas/`, built in P1-M3) | 188 | 0 | 0 | 27 |
| nerdamer-prime 1.5.0 alone | 195 | 6 | 1 | 14 |
| nerdamer-prime behind EIE's own checks | 190 | 0 | 0 | 25 |
| In-house first, then gated nerdamer-prime | 210 | 0 | 0 | 5 |

The in-house engine's gap is indefinite integration (15 of 40). On this
set EIE's checks turned every wrong nerdamer-prime answer into an
abstention. **Recommendation, for the owner to decide:** keep the in-house
engine as the default; if more coverage is wanted, adopt nerdamer-prime
1.5.0 (exact pin) **only** as a fallback whose every answer must pass
EIE's checks, starting with indefinite integration. Against adoption:
nerdamer-prime returned different output for repeated identical calls in
one process, so an adapter would need a fresh instance or caching. Status
stays **Proposed**; nothing is installed.

---

## ADR-030 — Phase 1 integrated architecture and build order

**Status:** **Accepted** (owner, by number, 2026-12-03). The owner had
approved the architecture (shared Question Representation, Knowledge
Layer, six engines, independent verification and abstention rules) and the
build order P1-M1 to P1-M8 earlier the same day, then accepted this ADR by
number. Full record: `docs/PHASE1_APPROVAL.md`.

**Decision.** EIE-01 to EIE-06 are one architecture, not six wrappers:

- One shared Question Representation (QR) that every engine reads and
  adds to, with a run trace.
- One versioned Knowledge Layer (curriculum graph, concepts and
  sub-concepts, prerequisites, formula library with validity conditions,
  constants, chemical data, fact cards, misconceptions, verified solution
  graphs, question-to-concept links), each entry with provenance, version,
  validation status and usage permissions; the four tracks mapped
  independently.
- Deterministic computation and structured knowledge first; models are
  optional, behind the provider-agnostic gateway, and none run while G-2
  is pending.
- EIE-04 verification is independent of the solver; an answer is shown as
  correct only with a "verified" verdict; otherwise EIE abstains or labels
  it unverified.
- Each capability has its own development and blind evaluation and a
  provisional release gate; no automatic placement, verified-answer claim
  or authoritative explanation bypasses its gate.

**Consequences.** Coverage grows chapter by chapter and abstention is high
at first; that is the intended, honest behaviour.

---
## ADR-031 — Knowledge Layer format: canonical files, generated database mirror

**Status:** Proposed (2026-12-03, P1-M1). Within ADR-030; not accepted.

**Context.** ADR-030 requires one versioned Knowledge Layer whose every
entry carries provenance, version, validation status and usage permissions,
with the four tracks mapped independently. Entries are reviewed by people,
and review must be auditable.

**Decision.**

- The canonical copy of each store is a YAML file under `knowledge/`,
  changed only through pull requests. Diffs are the review record of
  content changes; `reviews` inside an entry are the record of human
  acceptance.
- `src/server/knowledge/check.ts` enforces what the schema cannot:
  unique ids, concept references, prerequisite cycles, formula parsing,
  declared variables, units and dimensions, per-track chapter maps against
  that track's syllabus and concept cards, no JEE Advanced mapping without
  a syllabus map, two distinct human accepts for reviewed statuses from
  the owner or reviewers on the owner-controlled `knowledge/reviewers.yaml`,
  each review bound to the entry's version and content hash, no
  self-review, origin matching the registry tier. Agent commits may not
  add review records (guardrail), and such PRs are never self-merged.
- Effective uses = the entry's permitted uses ∩ the active licence of its
  registry source, computed when the seed is built.
- The database mirrors the files (`knowledge_entries`, `knowledge_track_map`,
  `concept_edges`) through a deterministic generated seed. Only the seed or
  the service role writes; RLS shows students only approved, displayable
  entries. Constraints repeat the key rules as defence in depth.
- `question_concepts` is database-native (it grows with the question bank);
  the engine may only suggest.

**Alternatives.** Database as the canonical store with an admin UI: better
for non-engineer editors later, but review history and diffs would need to
be built first. Revisit when reviewers edit content directly.

**Consequences.** Changing knowledge needs a PR and a seed rebuild
(`npm run knowledge:seed`; `check:quick` fails on a stale seed). Hosted
environments will need a migration-style loader instead of the seed; that
is designed when hosting is approved.

## ADR-032 — New formulas are not verified until cleared

**Status.** Proposed (2026-12-04). Engineering default under the standing
authorization; it only makes the verifier more cautious. The owner may
revise it.

**Context.** P1-M8 added 19 draft formulas. Seven independent reviews of
the pull request each found natural CBSE/JEE/NEET wording where the
pipeline answered wrongly with a new formula and EIE-04 still said
"verified": whose mass, which radius, which body does the work, net versus
single quantities, signs, relativistic speeds, angular frequency, counts
versus moles. Rules added after each review closed that review's cases but
not the next review's.

**Decision.** EIE-04 keeps a list of formulas not yet cleared for
verification (`NOT_YET_CLEARED` in `src/server/engine/verifier/verify.ts`).
A graph that uses one is at most "unverified", with a note saying why. The
solver may still answer, and nothing it answers with those formulas is shown
as correct. A formula leaves the list only after a human-reviewed held-out
evaluation of questions that use it meets the EIE-04 gate. The vocabulary
and the cautious rules written for these formulas stay in place.

**Alternatives.** Keep adding rules per review: did not converge in seven
rounds. Remove the formulas: loses solver coverage and the work towards
clearing them.

**Consequences.** Verified coverage on the development sets stays at the
pre-P1-M8 level (69 graphs). The words these formulas need are plain only
in graphs that use them, so the verifier's vocabulary for older formulas is
the same as before; a final review found that widening it everywhere let
wrong answers with older formulas through. The same holds for the
quantity kinds. A ninth review ran 2,940 stems through `main` and this
change; after its one finding was fixed, no answer with an older formula
is verified that `main` did not verify, except one correct answer the
solver newly reaches. Clearing needs the reviewers the owner is
recruiting. The earlier formulas went through six review rounds in P1-M4
and also lack human-reviewed evidence; this ADR does not change their
status.

**Full proposal (2026-12-04).** The complete formula and
answer-verification architecture the owner asked for (symbolic, numerical
and dimensional verification, independent methods, disagreement handling,
uncertainty, failure cases, formula clearance options) is in
`docs/decisions/VERIFICATION_ARCHITECTURE.md`. Still Proposed.


## ADR-033 — Exam configuration model: tracks as versioned data

**Status.** Accepted with conditions by the owner on 2026-12-05 (message
cmsg_01Uzs1TTmGhP8xXZMno9eUXS1TjJJ4yZkCBuuRWqhHjEy2). The conditions below
are binding and override the proposal where they differ.

**Owner's conditions.**
1. Configurations are versioned.
2. Full audit history of every change.
3. Role-based permissions (`exams.configure`, `super_admin` only).
4. Validation before a change is saved.
5. Shared engine logic stays separate from exam rules: a configuration is
   data the engine reads; it cannot change the engine's reasoning,
   verification or abstention behaviour.
6. Incomplete or unvalidated tracks can be disabled.
7. No automatic activation of a new configuration: publishing a version
   and making a track `active` are separate, explicit human actions.

**Scope widened (same message).** CBSE classes 8–10 are approved for the
long-term scope. They may be configured, but not activated or populated
with unverified content. CBSE curriculum requirements, NCERT materials and
IIT Foundation programmes are kept as distinct sources and are never
treated as one another. Item 4 of the decision below is amended
accordingly.

**Context.** The owner wants one shared engine with separate examination
configurations, CBSE 8–12, JEE Main, JEE Advanced, NEET and future exams,
and no premature activation of tracks. Today a track is a row in
`exam_tracks` with a name and `is_active` (all four true); everything that
differs by exam is spread over syllabus versions, marking schemes and
code. `docs/architecture/ENGINE_INTEGRATION.md` §4 and
`docs/phase1/PHASE1_CLOSURE.md` D.4 proposed this ADR.

**Decision (proposed).**
1. `exam_tracks.status`: `planned`, `internal`, `beta`, `active`,
   `retired`, replacing `is_active`. Only `active` tracks are offered to
   students; `internal` is visible to staff and synthetic accounts only.
   Changing status is an audited `super_admin` action.
2. `exam_configurations`: one row per track per version (immutable once
   published; a change is a new version). Fields: syllabus version, class
   levels offered, allowed question formats, answer rules (integer,
   decimals, rounding), marking scheme reference with its cited source,
   stated-value conventions (empty until a reviewer confirms one),
   difficulty calibration reference, per-capability engine release flags
   (all off), ads policy flags (dashboard and curriculum browsing only).
3. The engine service receives the configuration version as input and
   records it in the QR; a test runs the same question under two
   configurations and asserts the outputs differ only where the
   configurations differ.
4. CBSE stays one track with class levels. Classes 8–10 may be configured
   (owner, 2026-12-05) but are not offered to students until the owner
   activates them; offered class levels today: 11–12.
5. Initial state after migration: CBSE, JEE_MAIN, NEET_UG `internal`;
   JEE_ADV `planned`. No track is `active` until the owner says so.

**Consequences.** Adding an exam becomes data plus review, not code. The
admin Examinations page becomes editable. The migration changes how
students see tracks (only `active` ones), which is a product decision for
the owner. Until accepted, the admin page is read-only and the current
`is_active` rows are left as they are.

**Implementation (2026-12-05, `20261205130000_exam_configuration.sql`).**
Built under the conditions above: status replaces `is_active`; versioned
`exam_configurations` with a closed set of exam rules and no engine field;
validation before every save and publish; immutable published versions;
audit triggers that also record service-role writes; separate calls to
publish, put into use and change status; beta/active refused unless the
configuration in use has a person-confirmed syllabus. As item 1 says,
visitors and real accounts now see no track (none is `active`); staff and
synthetic accounts see the `internal` ones. Admin screens:
`/admin/exams/[track]`. The validation, immutability, audit and opening
rules are triggers, so they also hold for service-role writes; a published
configuration's marking schemes and syllabus version cannot be changed
under it.

**Not built yet (stated plainly).** Item 3 (the engine receives the
configuration version and records it in the QR, with a two-configuration
test) is not implemented, and nothing reads `exam_configurations` at run
time: practice and tests still use the track's marking schemes directly, so
"put into use" records the configuration of record without changing
behaviour. Item 2 fields not yet present: cited marking-scheme source on
the configuration, stated-value conventions, difficulty calibration
reference, per-capability engine release flags (engine release stays
governed by the gates, not by configuration), ads flags. Existing
enrolments in a track that is no longer visible to the account drop out of
the student's list (acceptable while registration is closed).

## ADR-034 — Platform surfaces, admin permissions and student-data access

**Status.** Proposed (2026-12-05). Engineering default under the owner's
2026-12-05 authorisation of admin dashboard, student UI, navigation, role
and permission architecture; the owner may revise it.

**Context.** The owner asked for an admin control centre and a student
experience that feel like one product, with role-based access, secure
admin privileges and student data isolation.

**Decision.**
1. One Next.js app with three surfaces: public, student (route group `(student)`) and
   admin (`/admin`), each with its own layout and guard
   (`docs/architecture/PLATFORM_ARCHITECTURE.md` §2).
2. Pages and services check named permissions, mapped from roles in one
   code module and mirrored by `private.has_permission()` in SQL, with a
   test that the two agree. Two roles are added: `support` and `analyst`.
3. Every admin write is checked three times: layout guard, service
   function, RLS.
4. Staff never select student tables directly. Student views go through
   `security definer` RPCs that check the permission, return minimal
   columns and audit every individual-student read. Aggregates suppress
   cells with fewer than 5 real students.
5. Synthetic accounts are marked (`profiles.is_synthetic`, reserved
   `.invalid` email domain) and excluded from aggregates unless explicitly
   included and labelled.
6. Registration defaults to closed; only invite-only sign-up exists. Open
   public registration is not implemented.
7. The owner (`super_admin`) never counts as one of two independent
   reviewers.

**Consequences.** A little more SQL per admin read, in exchange for an
audited, testable boundary around minors' data. No new dependency or
service. Residual risk (PF-2 review): live aggregates refreshed on every
load can differ by one between two loads, revealing that one student acted.
Accepted while no real students exist; to be revisited (for example with
daily snapshots or noise) before any real student is admitted.

## ADR-035 — Student website implementation defaults

**Status.** Proposed (2026-12-09). Engineering defaults taken while
building the student website at the owner's request ("EIE — BEGIN STUDENT
WEBSITE DEVELOPMENT", 2026-12-09); the owner may revise any of them. DD-O12
(palette and fonts) and DD-O13 (maths rendering) stay open.

**Context.** `docs/student-experience/FINAL_IMPLEMENTATION_PLAN.md`
Stages 0–7 needed a few choices the plan leaves to engineering: where
Stage 6/7 data lives before their migrations are approved, how the Stage 0
previews are kept out of production, and how components name the shape of
server data without importing server code.

**Decision.**
1. The proposed palette is implemented as provisional tokens
   (`src/lib/design/tokens.ts`, `globals.css`) with light and dark sets,
   every text pair tested for WCAG AA. Fonts are CSS stacks only (no font
   download, no dependency) until DD-O12 is decided.
2. Bookmarks, problem reports and the weekly study target are device-local
   (`src/lib/student/local-store.ts`, Zod-validated on read) until the
   Stage 6/7 migrations are approved; every screen that shows them says so.
   No migration was added for the student website.
3. The Stage 0 previews (`/preview/*`) use original, labelled demo items
   with a demo marking (+1, 0, 0), never the database, and are served only
   in development or when `EIE_PREVIEWS=1` is set on a production build.
4. Components may use **type-only** imports from `src/server/*` (ESLint:
   `@typescript-eslint/no-restricted-imports` with `allowTypeImports`), so a
   runner can name `AttemptView`; value imports stay refused, and the
   service-role client stays refused in full.
5. Each enrolment is one study context; a CBSE context is one class, and
   the existing analysis runs only on that class's chapters
   (`getTrackActivity(client, track, chapters)`).

**Consequences.** No new dependency, service, migration or spend.
Device-local data does not follow the student between devices and can be
read by another user of the same browser profile (`SECURITY.md` §7); it is
replaced by the Stage 6/7 tables when they are approved.

## ADR-036 — Owner console at /owner and role-based login

**Status.** Proposed (2026-12-10). Engineering defaults taken while building
the owner/admin dashboard at the owner's request ("EIE — PLATFORM
FOUNDATION: AUTHENTICATION + OWNER/ADMIN DASHBOARD"); the owner may revise
them.

**Decision.**
1. The control centre moves from `/admin` to `/owner` (canonical), with its
   own shell (`OwnerShell`), not the student shell. `/admin/*` redirects.
2. Roles reuse ADR-034: OWNER = `super_admin`; ADMIN = any other staff role
   (a fixed permission bundle). Permissions are assigned by granting or
   revoking roles; no per-user permission table was added.
3. The Owner role is provisioned outside the app only
   (`scripts/dev/provision-account.ts`); nobody changes their own roles or
   status; new staff accounts are not invited by e-mail (registration closed,
   no mail sending approved) but existing accounts are found by exact e-mail.
4. After sign-in staff land on `/owner`, students on the student app.
   Students at `/owner` get 404; staff without a section's permission get 403.
5. Student suspension = profile status + auth ban + session deletion. The
   database also refuses an existing, unexpired token (2026-12-10,
   `20261210110000_suspension_enforcement.sql`): a RESTRICTIVE policy on
   every `public` table plus PostgREST's `db_pre_request` hook. Rejected
   alternative: shortening `jwt_expiry` (still leaves a window and costs more
   refreshes for everyone).
6. Confirming a draft syllabus version needs `exams.configure` (Owner) and a
   typed version code.

**Consequences.** One migration (`20261210100000_owner_console.sql`), no new
table, role, permission or dependency. `experimental.authInterrupts` is on
for `forbidden()`.


## ADR-037 — JEE short notes: chapter PDFs from the repository, behind a preview flag

**Status.** Proposed (2026-12-11). Engineering defaults taken while building
the chapter-wise short notes at the owner's request ("EIE — Phase 1:
Chapter-wise Short Notes Integration"); the owner may revise them.

**Context.** The owner asked for Physics, Chemistry and Mathematics short
notes in the student site (Subject → Learning options → Short Notes →
Chapter → read/download), from the latest AI-drafted PDFs (Final Review
Draft v2, 66/78/89 pages). The notes have no human approval, so they must
stay in a controlled preview, keep their disclaimers and never be labelled
verified or approved.

**Decision.**
1. **Splitting.** `scripts/build-study-notes.ts` copies pages (vector
   content unchanged) from the three source PDFs into one PDF per chapter.
   Chapter boundaries come from the documents: every chapter starts on a new
   page with "<n>. Title" and the "Syllabus scope" box; the script checks the
   titles against the contents page, that chapter numbers run 1..n, and that
   every source page is used exactly once (cover, contents, chapters,
   appendix). Each chapter file starts with the subject's cover page (AI
   status, disclaimer, tag legend); the review appendix is its own file.
   At the owner's request (2026-12-11) the running page footer ("FINAL
   REVIEW DRAFT v2 · AI-DRAFTED STUDY AID · NOT YET HUMAN-REVIEWED · … Page
   n / N") is cropped off every output page (the bottom 25 pt; page content
   is copied unchanged, the band is outside the visible page). The review
   status stays on each file's cover page and on every notes page of the
   site.
   `--check` proves the committed files are reproducible. Sources stay in the
   project files, unchanged; their SHA-256 is in the manifest.
2. **Storage.** The chapter PDFs (about 10 MB) are committed under
   `content/study-notes/jee/` with `manifest.json` (subject, stable chapter
   id, number/order, slug, title, AI scope tag, source page range, file,
   pages, bytes, SHA-256, collection status). No database table
   and no Storage bucket: the notes are static, versioned with the code, and
   a migration would add nothing a preview needs. Future quizzes attach to
   the manifest's chapter ids. Moving the files to a private Supabase Storage
   bucket (like `intake`) is the natural step before real students.
3. **Access.** PDFs are served only by
   `GET /api/v1/study-notes/{subject}/{slug}/file`, which reads only files
   named in the manifest, checks their SHA-256, and requires a signed-in,
   active (not suspended) account with a JEE Main or JEE Advanced enrolment
   (tracks stay separate: NEET and CBSE students are told the notes are for
   JEE). Responses are `Cache-Control: private`. Pages use the same checks.
4. **Preview flag.** On in development and tests; a production build serves
   the notes only with `EIE_STUDY_NOTES_PREVIEW=1` (E2E sets it). Registration
   stays closed, nothing is deployed.
5. **Reader.** `pdfjs-dist` renders pages to canvas in the browser, because
   phone browsers do not show PDFs inline. Fit-to-width, zoom, download,
   previous/next chapter, way back to the list. No text layer yet (the PDF
   download keeps the selectable text).

**Dependencies.** `pdfjs-dist` 6.5.438 (Apache-2.0, runtime, reader only,
loaded on the reader page) and `pdf-lib` 1.17.1 (MIT, dev only, splitting).
Both free; no external service, API or tracking.

**Consequences.** No migration. Quiz options are shown as "Coming soon" and
have no routes. Not built: quizzes, ads, text layer/search in the reader,
per-chapter progress.
