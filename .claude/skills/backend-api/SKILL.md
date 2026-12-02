---
name: backend-api
description: Recipe for adding or changing an EIE API endpoint or service - Zod schema, service function returning Result, thin Next.js route handler under /api/v1, status-code mapping, caching headers, and unit plus integration tests. Use when building backend features, route handlers or server actions.
---

# Backend service and API recipe

Reference implementations: `src/server/exams/` with
`src/app/api/v1/attempts/route.ts`, and `src/server/curriculum/`.

## Steps

1. **Schema** in `src/server/<module>/schemas.ts`. Use `.strict()` objects,
   bounded strings and arrays, enums for track codes. Export the inferred type.
2. **Service** in `src/server/<module>/<name>-service.ts`:
   - signature `(client: SupabaseClient<Database>, input: unknown) => Promise<Result<T>>`;
   - `safeParse` the input first and return `err("invalid_input", ...)` with a
     user-safe message;
   - query through the passed client (RLS applies); map "no row" to `not_found`,
     never to an empty success that hides an authorisation failure;
   - log failures with `log("error", "event_name", {...})` without PII; return `err("internal", "...")`.
   Export it from the module's `index.ts`.
3. **Route** in `src/app/api/v1/<resource>/route.ts`: create the client with
   `createUserClient()`, read the body with `request.json().catch(() => null)`,
   call the service, return `jsonResult(result)`; use 201 for creation as in
   `attempts/route.ts`. Public, user-independent data may pass `{ cacheSeconds }`;
   anything per-user stays `no-store`.
4. **Status codes** come only from `httpStatusFor()` in `src/lib/result.ts`. Add a
   new error code there (with a test in `result.test.ts`) rather than hand-mapping.
5. **Tests**
   - unit: schema edge cases and pure logic, `src/server/<module>/*.test.ts`;
   - integration: `*.integration.test.ts` against the local stack
     (`SUPABASE_INTEGRATION=1`, helpers in `src/test/local-supabase.ts`), including
     "student B cannot read student A's data";
   - if the endpoint is user-facing, a Playwright step in `e2e/`.
6. **Docs**: the API list in `docs/SYSTEM_ARCHITECTURE.md`, `PROGRESS.md`.

## Rules that reviewers check

- No business logic in the route file; no `any`; no service-role client without
  a comment explaining why RLS cannot apply.
- Exam integrity: answer keys are never returned while an attempt is in progress;
  grading happens server-side (database functions, ADR-023).
- Validate on the server even if the UI validates too.
- Every external call (model provider, storage) has a timeout and a typed failure.

Run `npm run check:quick`, then the integration tests with the local stack
(`bash scripts/dev/db-local.sh fresh && npm run test:integration`).
