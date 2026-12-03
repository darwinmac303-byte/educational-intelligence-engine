---
name: release-readiness
description: Regression testing and release readiness for an EIE branch or milestone - running the full gate, comparing evaluations with the baseline, writing the readiness report with verbatim failures and skipped checks, and the PR checklist. Use before opening a milestone PR, at a checkpoint report, or when asked whether something is ready.
---

# Regression testing and release readiness

## Run the gate

```bash
npm run check:quick     # minutes: guardrails, config, data, typecheck, lint, format, unit
npm run check:full      # + build, eval harness, DB lint, pgTAP, seeds, types,
                        #   integration, engine eval vs baseline, E2E
```

`scripts/dev/release-check.mjs` writes `reports/release-check-<time>.md` with
PASS / FAIL / SKIPPED per check, failing output verbatim, commit and
environment. For the DB-dependent steps start the stack first:
`bash scripts/dev/db-local.sh fresh` (Docker). If a step is SKIPPED, the
branch is **not** shown ready; say which checks did not run and why.

When a run fails: re-run only the failing check while fixing it, then the
full gate once at the end. Every bug fix adds a regression test.

## Readiness report (what the owner reads)

1. Scope: branch, base, PR numbers, what changed.
2. Gate results table (from the report), with CI run links.
3. Evaluation: `eval-compare` output vs `eval/engine/results/latest.json`;
   every regression explained.
4. What works, what does not, known weaknesses, open risks (security,
   performance, content rights), prioritised fixes.
5. What needs the owner: merges, approvals, decisions (never assume them).

Never write "production ready", "accurate" or "guaranteed" because tests pass.
Use the status words from CLAUDE.md §5.1.

## PR checklist

- [ ] `npm run check:quick` passes locally; CI green (app, eval if touched, guardrails)
- [ ] migrations: pgTAP tests + `DATABASE_SCHEMA.md`; types regenerated
- [ ] docs per CLAUDE.md §9; `PROGRESS.md` updated
- [ ] `eie-review` checklist done; independent `code-reviewer` pass for non-trivial changes
- [ ] PR body states what was run and what was not
- [ ] no merge: the owner merges
