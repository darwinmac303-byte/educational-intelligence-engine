---
name: supabase-security
description: Procedure for any Supabase schema change - writing a migration, row-level security policies, grants, pgTAP RLS tests, regenerating types and resetting the isolated local database. Use for migrations, RLS, database functions, seeds or any database security question.
---

# Supabase migrations, RLS and local database

Schema changes only through migrations (CLAUDE.md §5.9). Everything here runs
against the **local** stack; nothing touches a hosted project (the hooks block
`supabase link`, `db push`, `--linked`, `--db-url`).

## Local database lifecycle

```bash
bash scripts/dev/db-local.sh fresh    # start (Docker) + reset + pgTAP + regenerate types + .env.local
bash scripts/dev/db-local.sh reset    # re-apply all migrations and supabase/seed/*.sql
bash scripts/dev/db-local.sh status | stop
```

The local stack is shared by all worktrees on a machine: run DB tests from one
worktree at a time.

## Writing a migration

1. New file `supabase/migrations/YYYYMMDDHHMMSS_snake_case.sql` with a timestamp
   later than every existing one. Never edit a migration that is on `main`
   (the pre-write hook blocks it); add a corrective migration instead.
2. In the same migration, for every table holding user data:
   - `alter table ... enable row level security;` (pgTAP `01_rls_enabled` fails otherwise);
   - explicit policies per operation and role; owner checks use `(select auth.uid())`;
   - revoke defaults you do not need; grant only what the app uses;
   - private helper functions go in the `private` schema; `security definer`
     functions set `search_path = ''` and fully qualify names.
3. Answer keys, rights records and other privileged data are not readable by
   `authenticated` directly; expose them through functions that enforce the rule
   (see `20261202160000_attempts.sql`).
4. Content tables keep `origin`, source, licence, version and review status
   (CLAUDE.md §5.5); `official_exam_ref` only when `origin = 'official_exam'`.

## Testing

Add `supabase/tests/database/NN_<topic>.test.sql` (pgTAP; copy the structure
of `06_attempts.test.sql`): for each policy prove the owner can, another
student cannot, `anon` cannot, and admin paths behave. Then:

```bash
npx supabase db lint --level warning --fail-on warning
npx supabase test db
npm run db:types && git diff --exit-code src/lib/database.types.ts || echo "commit the regenerated types"
npm run test:integration
```

`src/lib/database.types.ts` and the seed SQL are generated; the hooks block hand edits.

## Docs

`docs/DATABASE_SCHEMA.md` (mandatory, enforced), `docs/SECURITY.md` when access
rules change, an ADR for a structural decision. Destructive changes to real data
(drop, truncate, delete) need the owner's approval before they run anywhere but local.
