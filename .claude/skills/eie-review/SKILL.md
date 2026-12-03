---
name: eie-review
description: Security audit and code review checklist for EIE changes - CLAUDE.md non-negotiables, RLS and service-role use, input validation, secrets, exam integrity, track separation, honest status claims, tests and docs. Use before opening or updating a PR, when reviewing a diff, or for a security audit of an area.
---

# Security auditing and code review

Review the diff, not the intent. Report findings ranked: **blocking** (bug,
security hole, rule violation), **should fix**, **nit**. Each finding has
file:line, what is wrong, a concrete failure scenario, and the fix.

## Get the diff

```bash
git diff --stat origin/main...HEAD           # or the stacked base branch
node scripts/guardrails/check-pr.mjs --base <base>   # secrets, doc duties, migration edits
```

## Checklist

**Correctness**: edge cases (empty, null, max length, timezone, rounding);
error paths return typed `Result`s; concurrency on attempts (double submit,
out-of-order saves); tests cover the change and would fail without it.

**Authorisation and data**: every new table has RLS and pgTAP tests; queries go
through the user client; service-role use is server-only and justified;
another student's data returns 404/empty, never data; answer keys never leave
the server during an attempt.

**Input and output**: Zod at every boundary (`.strict()`, bounds); no SQL
string building; no `dangerouslySetInnerHTML` with user content; redirects use
`safeRedirectPath`; errors carry no SQL or stack traces; logs carry no tokens,
passwords or full PII.

**Secrets and config**: no keys in code, fixtures or docs; new env vars added to
`.env.example` (names only) and `src/lib/env.ts`.

**EIE rules**: tracks separate; content provenance kept; AI/synthetic items not
labelled official; no fake statistics or invented content; ads absent from
lessons, practice, pre-mock and exams; numerical answers verified by
computation; no paid calls in tests; no new dependency without an ADR line.

**Claims**: PR text and docs use the status words correctly; nothing is called
tested without a test that runs in CI; no "accurate" or "production ready"
because tests pass.

**Docs**: the CLAUDE.md §9 table.

For a fresh-eyes review use the `code-reviewer` agent (and `db-security-auditor`
for migrations); they did not write the code, which is the point.
