---
name: performance
description: Measuring and improving EIE performance and cost - profiling before optimising, query and index design under RLS, caching rules for model responses and embeddings, bundle and rendering cost, and why no capacity claim is made without a load test. Use for slow pages or queries, optimisation work, caching, or any latency, throughput or cost question.
---

# Performance and optimisation

Rules: CLAUDE.md §5.7 (no capacity claim without a measurement) and §5.11 (cost
discipline). Targets in the spec are PROPOSED objectives until a load test proves
them (`docs/TESTING.md` §5). k6 is not installed yet; adding it needs a
`docs/DECISIONS.md` entry.

## Procedure

1. **Measure first.** Reproduce with numbers: route timing in the browser
   network panel or `curl -w '%{time_total}'` against `npm run build && npm start`
   (never against `next dev`), `explain (analyze, buffers)` for SQL on the local
   stack, engine micro-timings from `scripts/evaluate-engine.ts`.
2. **Find the bottleneck**, then change one thing.
3. **Re-measure** with the same method and report before/after with the
   environment ("single process, development container").

## Common fixes in this stack

- **Database**: index the columns used by RLS policies and joins (policies run
  per row); wrap `auth.uid()` as `(select auth.uid())` so it is evaluated once;
  avoid N+1 by selecting nested relations in one PostgREST call or an RPC;
  paginate. Add the index in a migration with a pgTAP test.
- **Caching**: public, user-independent data (syllabus, tracks) uses
  `jsonResult(result, { cacheSeconds })`; per-user data stays `no-store`.
  Model responses and embeddings are cached by content hash; unchanged content is
  never re-embedded (ADR-009).
- **Frontend**: keep pages as server components; ship client JS only for
  interaction; check `npm run build` output sizes before and after.
- **Engine**: computation-first paths are sub-millisecond; anything that calls a
  model needs a timeout, a cache and a budget.

## Never

- Quote a capacity ("handles 2,000 students") without a load test report.
- Start GPUs, paid load-testing services or staging spend without the owner
  (the Bash hook blocks cloud/GPU instance creation).
- Trade correctness or exam integrity (autosave, server clock, grading) for speed.
