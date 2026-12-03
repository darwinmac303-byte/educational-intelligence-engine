# Before/after evidence for the four high-severity fixes (PR #14)

Captured 2026-12-03 on local Supabase with synthetic data only. "Before"
means the code as it was on the PR that introduced the problem; "after" is
PR #14's head. Re-run with the commands below.

| Fix | Before | After | How to reproduce |
|---|---|---|---|
| Answer-key leak during a running exam | `leak-before.txt`: 5 exam questions also served in practice; practising one returns `"key": {"correct": "B"}` and the explanation. `db-before.txt`: test 09 fails 1, 2, 6, 8 | `leak-after.txt`: 0 overlap, nothing returned. `db-after-verbose.txt`: 09 passes 9/9 | Move `20261202230000_exam_integrity.sql` aside, `npx supabase db reset`, `psql "$DB_URL" -f scripts/dev/exploit-exam-key-leak.sql`; restore and repeat |
| Licensing-gate bypasses | `db-before.txt`: 08 fails 6 of 8, 10 fails 7 of 10 (plus errors where the fix's objects do not exist yet), 11 fails 2 of 4 | 08 8/8, 10 10/10, 11 4/4 | Move `2026120222*`, `2026120224*`, `2026120225*` aside, reset, `npx supabase test db supabase/tests/database/08_rights_bypass.test.sql` etc. |
| Open redirect after sign-in | `redirect-before.txt`: 3 of 17 fail; `/.//evil.example` resolved to `//evil.example` (a protocol-relative off-site URL) | `redirect-after.txt`: 17/17 | `git show <m7>:src/lib/safe-redirect.ts > src/lib/safe-redirect.ts && npx vitest run src/lib/safe-redirect.test.ts` |
| Guardrail-hook bypasses | `guard-before.txt`: 11/42 as expected; every one of 30 bypasses allowed, and `supabase db push --local` wrongly denied | `guard-after.txt`: 42/42 | `node scripts/dev/guardrail-bypass-evidence.mjs <tree with PR #12's .claude and scripts/guardrails>` |

The four control commands at the top of the guardrail corpus are blocked in
both runs, which shows the old hooks were running and simply missed the
bypass forms.
