# Testing Strategy

Status: **Planned** (Phase 0). Tooling is installed in Phase 1.

## 1. Layers

| Layer | Tool | Scope | Runs |
|---|---|---|---|
| Static | `tsc --noEmit`, ESLint, Prettier | Whole repo | Every push (CI) |
| Unit | Vitest | Pure functions, service logic with mocked DB/AI, scoring, mastery math | Every push |
| Integration | Vitest + local Supabase | Services against a real Postgres; migrations apply cleanly | Every PR |
| Database / RLS | pgTAP (`supabase test db`) | Every policy: owner can, other student cannot, anon cannot, admin can | Every PR touching migrations |
| Auth | Playwright + Vitest | Sign-up, verify, login, reset, session expiry, role gating | Every PR |
| API | Vitest (route handler tests) | Validation errors, authorisation, status codes | Every PR |
| Exam engine | Vitest + Playwright | Autosave idempotency, out-of-order writes, refresh, offline then reconnect, deadline, double submit, concurrent submit, scoring per marking scheme | Every PR touching exams |
| AI evaluation | `eval/` harness | Retrieval recall, answer accuracy, citation faithfulness, cost | Offline fixtures in CI (no paid calls); live runs manually with approved budget |
| E2E | Playwright | Core journeys on mobile and desktop viewports | Every PR (smoke), nightly (full) |
| Accessibility | axe-core in Playwright | Key pages | Every PR |
| Load | k6 (or Artillery) | Answer-save and submit throughput | Phase 8 and Phase 12 |

## 2. Rules

- A feature is **Tested** only when its tests exist, run in CI and pass.
- Every bug fix adds a regression test.
- No paid API calls in CI. AI tests use recorded fixtures; live evaluation
  is a separate, manually triggered, budgeted job.
- Test data is synthetic. No real student data in tests or fixtures.
- Scoring logic gets table-driven tests per track's marking scheme,
  including negative and partial marking.
- Every migration is tested up from an empty database.

## 3. Critical scenarios (must exist before Phase 8 exit)

1. Student answers Q5, loses network, answers Q6–Q9, reconnects → all saved.
2. Two tabs send conflicting answers → highest `client_seq` wins.
3. Submit pressed twice / from two devices → one result.
4. Answer sent after deadline + grace → rejected, attempt auto-submitted.
5. Student B requests Student A's attempt → 404/empty, never data.
6. Answer key not readable during an in-progress attempt.

## 4. Coverage

Target ≥ 80 % line coverage on `src/server/`; coverage is a guide, the
scenarios above are the requirement.
