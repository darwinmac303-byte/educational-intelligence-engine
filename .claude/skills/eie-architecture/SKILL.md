---
name: eie-architecture
description: Orientation and workflow for changing EIE code - where code belongs (routes vs src/server vs src/lib), the Platform/Engine boundary, Result errors, status words, which docs to update, and the commands to run before a PR. Use at the start of any feature, refactor or bug fix in this repository.
---

# EIE architecture and development workflow

CLAUDE.md holds the rules; this skill is the procedure for applying them.

## 1. Find where the change belongs

| Change | Goes in | Never in |
|---|---|---|
| Business rule, DB access, grading, analytics | `src/server/<module>/` (auth, curriculum, questions, exams, analytics, engine) | routes, components |
| HTTP shape (parse body, call service, map Result) | `src/app/api/v1/**/route.ts` | business logic |
| Page / UI | `src/app/**/page.tsx`, `src/components/` | service-layer imports in components (ESLint blocks it) |
| Pure helper, Zod schema shared by client and server | `src/lib/` | Supabase clients |
| Schema change | a new file in `supabase/migrations/` | dashboard edits, edits of applied migrations |
| Offline evaluation (Python 3.12) | `eval/` | anywhere else (ADR-008 is accepted for `eval/` only) |

The Intelligence Engine (`src/server/engine/`) is computation-first and
model-optional (ADR-022). Platform code calls it through its exported
functions in `src/server/engine/index.ts`; it never reaches into engine
internals, and the engine never imports platform services.

## 2. Follow the existing patterns

- Services return `Result<T>` from `src/lib/result.ts` (`ok()` / `err(code, message)`);
  route handlers turn it into HTTP with `jsonResult()` from `src/server/http/json.ts`.
  Never throw to the client, never return SQL or stack traces.
- Every input crossing a trust boundary is parsed with Zod (`schemas.ts` in the module).
- Data access goes through the user's Supabase client so RLS applies. The
  service-role client is server-only and needs a written reason.
- Logging: `src/server/log.ts` (structured JSON, no tokens or full PII).
- Exam tracks are separate: pass the track explicitly, never default one track's
  pattern, marking or difficulty to another.

For the step-by-step recipes use the narrower skills: `backend-api`,
`supabase-security`, `frontend-experience`, `answer-verification`.

## 3. Before you call it done

```bash
npm run check:quick      # guardrails, data validation, typecheck, lint, format, unit tests
npm run check:full       # + build, eval harness, and DB/integration/E2E if the local stack runs
```

The report states PASS / FAIL / SKIPPED for each check. A skipped check is
not a pass. Use the status words exactly: Planned, In progress, Implemented,
Tested (tests exist, run in CI and pass), Production ready (never without
owner sign-off).

## 4. Docs in the same PR (CLAUDE.md §9)

The Stop hook and CI enforce the mechanical ones (migration → `DATABASE_SCHEMA.md`
+ pgTAP test; dependency → `DECISIONS.md`). Also update `PROGRESS.md` in every
PR, `AI_ARCHITECTURE.md` when engine behaviour changes, `SECURITY.md` for auth/RLS,
and append an ADR for any significant decision (status Proposed until the owner accepts it).

## 5. Branches and PRs

Small conventional commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). Work on a
branch; PRs are stacked on the previous milestone branch when they depend on it.
Never merge: merging needs the owner (the hooks block `gh pr merge`).
