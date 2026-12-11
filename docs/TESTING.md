# Testing Strategy

Status: **In use** for the application since Phase 1 milestone M1
(2026-12-02). Commands: `npm run typecheck`, `npm run lint`,
`npm run format:check`, `npm test` (unit), and with the local stack running
(`npm run db:start`, which since PF-4 also starts the Storage API used by
the intake tests): `npm run db:test` (pgTAP), `npm run test:integration`,
`npm run test:e2e` (after `npm run build`). CI: `.github/workflows/app.yml`.
Load tests (k6) and axe-core are not installed yet.
One-command gates: `npm run check:quick` and `npm run check:full`
(`scripts/dev/release-check.mjs`; a check whose prerequisite is missing is
reported SKIPPED, never passed). Guardrails for AI engineering sessions and
PRs: `npm run guardrails`, `npm run guardrails:test`, CI
`.github/workflows/guardrails.yml` (`docs/CLAUDE_CODE.md`).

## 1. Layers

| Layer | Tool | Scope | Runs |
|---|---|---|---|
| Static | `tsc --noEmit`, ESLint, Prettier | Whole repo | Every push (CI) |
| Guardrails | `scripts/guardrails/` (Node built-ins) | Changed files: secrets, forbidden files, applied-migration edits, doc duties; Claude Code config | Every PR (CI) and Claude Code hooks |
| Data | `npm run data:validate` | Question fixtures (schema, keys recomputed, no official claims), syllabus maps, eval fixtures | Every push (CI) |
| Unit | Vitest | Pure functions, service logic with mocked DB/AI, scoring, mastery math | Every push |
| Integration | Vitest + local Supabase | Services against a real Postgres; migrations apply cleanly | Every PR |
| Database / RLS | pgTAP (`supabase test db`) | Every policy: owner can, other student cannot, anon cannot, admin can | Every PR touching migrations |
| Auth | Playwright + Vitest | Sign-up, verify, login, reset, session expiry, role gating | Every PR |
| API | Vitest (route handler tests) | Validation errors, authorisation, status codes | Every PR |
| Exam engine | Vitest + Playwright | Autosave idempotency, out-of-order writes, refresh, offline then reconnect, deadline, double submit, concurrent submit, scoring per marking scheme | Every PR touching exams |
| AI evaluation | `eval/` harness + EIE-Bench (`AI_ARCHITECTURE.md` §3) | Answer accuracy, step validity, explanation rubric, hallucination, curriculum alignment, latency, cost, retrieval recall | Offline fixtures in CI (no paid calls); live runs manually with approved budget |
| E2E | Playwright | Core journeys on mobile and desktop viewports. Student website (2026-12-09): onboarding and settings (`auth.spec.ts`), practice, timed tests and progress (`practice.spec.ts`), study-context isolation (`student-contexts.spec.ts`), offline answer then reconnect (`exam-offline.spec.ts`), dev-only previews with keyboard shortcuts (`previews.spec.ts`; runs only against a server started with `EIE_PREVIEWS=1`, otherwise checks they are hidden and skips) | Every PR (smoke), nightly (full) |
| Accessibility | axe-core in Playwright | Key pages | Every PR |
| Load | k6 (open source) | Exam start, answer-save, submit and auto-submit under 2,000 simulated students (§5) | Phase 8 (free, local) and Phase 12 (staging, needs approval) |

## 2. Rules

- A feature is **Tested** only when its tests exist, run in CI and pass.
- Every bug fix adds a regression test.
- No paid API calls in CI. AI tests use recorded fixtures; live evaluation
  is a separate, manually triggered, budgeted job.
- Test data is synthetic. No real student data in tests or fixtures.
- Scoring logic gets table-driven tests per track's marking scheme,
  including negative and partial marking.
- Every migration is tested up from an empty database.
- The weakness framework is tested on simulated students with known
  abilities (`AI_ARCHITECTURE.md` §8.6).
- Preliminary-result tests (rules APPROVED 2026-11-29): preliminary
  chapters never appear in the confirmed list, never carry weakness or
  "focus area" wording, and never create a recommendation; a chapter
  reaches the confirmed list only after meeting the approved evidence
  requirement.
- Content workflow tests: an `ai_generated` item cannot reach `published`
  without two approvals by two different people, neither its author; an
  item without cleared rights cannot enter review; the audit log rejects
  UPDATE and DELETE.
- Ads tests: no ad code or ad network request on any lesson, tutor,
  practice, pre-full-mock or exam route (asserted in E2E); ads appear only
  on the dashboard and curriculum browsing when their switches are on; the
  global kill switch removes every ad; ad requests for minors and unknown
  ages are always non-personalised; no ad request carries academic data.

## 3. Critical scenarios (must exist before Phase 8 exit)

1. Student answers Q5, loses network, answers Q6–Q9, reconnects → all saved.
2. Two tabs send conflicting answers → highest `client_seq` wins.
3. Submit pressed twice / from two devices / racing the auto-submit job →
   exactly one result.
4. Answer sent after deadline + grace (grace PROPOSED 30 s, NOT APPROVED)
   → rejected, attempt auto-submitted. (Answers made before the deadline
   but delivered after it are an OPEN Phase 8 case, `DATABASE_SCHEMA.md`
   §6.1; this scenario will be updated once it is decided.)
7. Session rules (`AI_ARCHITECTURE.md` §8.1): answers 29 and 31 minutes
   apart give one and two practice sessions; starting an exam ends the
   practice session; a session with no answers or only repeat answers
   does not count toward a chapter; answers made offline and synced later
   stay in the session they were answered in (no sessions created,
   merged or split by synchronisation).
5. Student B requests Student A's attempt → 404/empty, never data.
6. Answer key not readable during an in-progress attempt.

### Evaluation harness tests (`eval/`, Phase 0.5-A)

The harness in `eval/` has its own Python test suite (pytest), separate from
the application tests above, which are not affected. It runs with the
network blocked and uses synthetic items and mock providers only, so it
makes no paid calls. Line and branch coverage of `eval/eie_eval` must be at
least 90 % (enforced by the test command). Ruff and strict mypy run with it.
In CI it runs in `.github/workflows/eval.yml` on standard GitHub-hosted
Ubuntu runners, only when `eval/`, `docs/eval/` or that workflow changes.
How to run it locally: `eval/README.md`.

### Engine parse evaluation (EIE-01, P1-M2)

`npm run eval:understanding [set.yaml]` scores the EIE-01 parser on a
labelled set (format accuracy, quantity P/R/F1, target kind and unit) per
track. With `EIE_BLIND_EVAL=1` it prints aggregates only. A blind set is run
once per frozen engine commit and never used for tuning; the parser's author
does not read it. A unit test guards the dev set against regressions; it is
not a release-gate measurement.

### Engine solver evaluation (EIE-03, P1-M3)

`npm run eval:solver [set.yaml]` runs EIE-01 then EIE-03 on each item and
reports, per track, answers agreeing with the key, wrong answers,
abstentions, answers where the key expects an abstention, and the number of
QRs showable as correct (must be 0 before EIE-04; the script exits 2
otherwise). Sets whose path contains "blind" or "heldout", or that declare
`blind: true`, print aggregates only. The held-out set is run once per
frozen solver commit and never read by the solver's author.

`eval/engine/solver-dev-v2.yaml` (P1-M8, 30 items) exercises the formulas
added in P1-M8. Pass it to `npm run eval:solver`, `eval:verifier`,
`eval:explanations` and `eval:complexity` with the two earlier development
sets. It is development data written by the solver's author.

### Classifier integration (EIE-02 v4, P1-M7)

`node scripts/dev/classifier-dev-eval.ts [--set=fixtures|m7-heldout|numeric-dev] [--errors [--v4]]`
compares v2, v3 and v4 (`eie-02/4`) on the development data, using the local
Supabase syllabus. The numerical set (`eval/engine/classifier-numeric-dev-v1.yaml`)
labels concepts, and scoring maps each to its track's chapters through the
concept cards. All of it is development data written by the classifier's
author. The blind sets are not read.

### Complexity evaluation (EIE-06, P1-M6)

Running `npm run eval:complexity` profiles every development item the
solver solves and reports the distribution. It is descriptive only.

Running `npm run eval:complexity -- --rankings <set.yaml>` measures the gate
against human pairwise judgements, following
`docs/phase1/EIE-06_RANKING_DESIGN.md`. It refuses judges who are not
appointed in `knowledge/reviewers.yaml`, and it refuses blind and held-out
sets. The ranking statistics are unit-tested only on synthetic fixtures,
which measure nothing about EIE-06.

### Explanation evaluation (EIE-05, P1-M5)

`npm run eval:explanations [set.yaml ...]` runs EIE-01, EIE-03 and EIE-04 on
each development item. For each correct, verified graph it composes an
explanation and runs the faithfulness checker. It then plants 12 kinds of
unfaithfulness (`src/server/engine/explain/mutate.ts`) and reports how many
the checker catches.

Blind and held-out sets are refused. Faithfulness is not quality: the
reviewer-acceptance half of the gate needs human ratings.

### Engine verifier evaluation (EIE-04, P1-M4)

`npm run eval:verifier [set.yaml ...]` runs EIE-01, EIE-03 and EIE-04 on
each item (default: the solver and verifier development sets) and reports:

- false alarms: correct solver graphs (agreeing with the key) that EIE-04
  refutes;
- verify rate: correct graphs that EIE-04 verifies (the rest stay unverified);
- caught: wrong solver graphs, and mutants of verified graphs, that are not
  verified, per error class (`src/server/engine/verifier/mutate.ts`, 17 kinds:
  misread or unconverted givens, swapped givens of the same or different
  kinds, wrong or misbound constants, altered, mis-cited or foreign formulas,
  inserted compute steps, perturbed or rounded values, wrong answer node,
  wrong unit label, other root).

Planted errors are designed by the verifier's author, so catch rates on them
are development indicators. A held-out set (`blind: true`) is refused unless
`--blind` is given; then only aggregates are printed, once per frozen
verifier commit.

### Review infrastructure (2026-12-04)

`src/server/review/review.test.ts` tests the review store and workflow on
synthetic items only: non-human reviewer ids refused, deterministic
assignment with author, conflict, calibration, subject, track and cap
exclusions, blind packets without keys, form checks, blind-answer
matching, state transitions and adjudicator eligibility (owner-only for
Knowledge Layer entries), Wilson and Fleiss' kappa values, audit-chain
tampering, a real store refused inside the repository, and reports
without item text. Passing these tests says the tooling works; it says
nothing about the engine's educational quality.

### JEE short notes (2026-12-11)

- Unit (`src/lib/study-notes/*.test.ts`): manifest schema, chapter counts,
  every source page used once, every file's size and SHA-256, no stray files,
  no "verified"/"approved" status; navigation, access and preview flag.
- E2E (`e2e/study-notes.spec.ts`, server started with
  `EIE_STUDY_NOTES_PREVIEW=1` by `playwright.config.ts`): the flow for all
  three subjects on mobile and desktop, every chapter file and appendix
  served intact, every chapter rendered by the reader, and refusals.
- `node scripts/build-study-notes.ts <source-dir> --check` (needs the owner's
  source PDFs, so it is not in CI) proves the committed PDFs are reproducible.

## 4. Coverage

Target ≥ 80 % line coverage on `src/server/`; coverage is a guide, the
scenarios above are the requirement.

## 5. Load-testing strategy (exam engine)

**Objective:** 2,000 concurrent exam-takers. This is a design and testing
objective. Until the tests below pass, the documented capacity is
"unmeasured", and after they run it is whatever was measured.

### 5.1 What is tested

The exam hot path, because it is the only place where many students act at
the same moment and data loss is unacceptable:

1. **Start spike:** all virtual students start the same exam within 2
   minutes (a scheduled mock at 10:00).
2. **Steady state:** each student loads questions section by section and
   saves an answer every 30–90 seconds (randomised), changes about 15 % of
   answers, marks some for review, and occasionally refreshes the page.
3. **Network faults:** 5 % of virtual students drop off for 30–120 seconds
   and replay their queued saves on reconnect, sometimes out of order.
4. **Submission storm:** 70 % of students submit in the last 3 minutes; the
   rest are auto-submitted by the deadline job; 2 % press submit twice or
   from two tabs.
5. **Background load:** 200 additional users browsing dashboards and 50
   tutor requests per minute (the AI provider is mocked with a fixed
   latency so we test our system, not theirs, and spend nothing).

### 5.2 Tools and environment

- **k6** (open source, run locally or from a free CI runner) generates the
  load through the real HTTP API. Scripts live in `tests/load/`. k6's paid
  cloud service is not used.
- A post-run **reconciliation script** compares every save the client
  received an acknowledgement for with the rows in the database.
- **Stage A (free):** local or CI Postgres with the same schema, to find
  slow queries, missing indexes and lock contention early (Phase 8).
- **Stage B (needs owner approval, estimated cost first):** a temporary
  staging Supabase project on the planned production compute tier and a
  Vercel preview deployment, for the full 2,000-user test (Phase 12).
  Torn down afterwards. Test data is synthetic.
- Ramp profile (PROPOSED, NOT APPROVED): 100 → 500 → 1,000 → 2,000 → 2,500 users, holding each step
  for 10 minutes, then the 2,000-user scenario end to end for a 60-minute
  compressed exam. The 2,500 step shows how much headroom exists.

### 5.3 Acceptance criteria (all must hold at 2,000 users)

**Critical criteria (owner-approved; a single failure fails the test, no
trade-offs):**

| Critical criterion | Target | How it is checked |
|---|---|---|
| **Zero lost answers** | 0 acknowledged saves missing or changed | Reconciliation script: every save the client got an acknowledgement for is present in the database with the same value (or a later value from a higher `client_seq`) |
| **Idempotent saves** | Replaying any save 1–5 times leaves exactly one response row with the same final value | 10 % of virtual students deliberately resend saves; row counts and values compared |
| **Exactly-once submission** | Every attempt has exactly one result, whether submitted once, twice, from two tabs, or by the auto-submit job racing a manual submit | Count of `attempt_results` per attempt = 1; scores identical to offline recomputation |
| **Reliable recovery after network interruption** | 100 % of saves queued while offline reach the server within 30 s (the 30 s figure is PROPOSED, NOT APPROVED) of reconnecting, in the right order, and the student's screen matches the server state after a refresh | Network-fault cohort (§5.1 item 3) plus Playwright offline/online tests during the load run |

Supporting criteria (**PROPOSED, NOT APPROVED; to be validated through
testing**):

| Measure | Target |
|---|---|
| Answer save latency (server) | p95 ≤ 300 ms, p99 ≤ 800 ms |
| Question/section load | p95 ≤ 500 ms |
| Exam start | p95 ≤ 1 s during the start spike |
| Submit and scoring | p95 ≤ 1.5 s; all auto-submits done ≤ 2 minutes after the deadline |
| HTTP error rate (5xx and timeouts) | < 0.1 % of requests, and every failed save succeeds on client retry |
| Scoring correctness | 100 % match against an offline recomputation of every attempt |
| Database CPU | ≤ 70 % sustained, ≤ 85 % peak |
| Database connections | Pool never exhausted (pooler in transaction mode) |
| Serverless functions | No throttling or cold-start error spikes on the hosting plan used |

### 5.4 Reporting

Each run produces a report in `docs/load-tests/` with: date, commit,
environment and tier, scenario, results against every criterion, graphs,
the bottleneck found, and the capacity statement ("passed at 2,000;
degraded at 2,400 because …"). A failed criterion becomes a tracked work
item; the target is not lowered silently. The test is re-run before beta
and after any change to the exam hot path or the database tier.
