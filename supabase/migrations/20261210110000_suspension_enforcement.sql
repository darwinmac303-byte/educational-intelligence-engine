-- Suspension is enforced by the database, including for sessions that
-- already exist (ADR-036, Proposed; docs/SECURITY.md "Owner console").
--
-- Why this is needed: suspension (20261210100000_owner_console.sql) bans the
-- auth user and deletes their sessions, so no new token can be issued. But
-- an access token already issued is a signed JWT that PostgREST accepts on
-- its signature until it expires (jwt_expiry, 1 hour), and every RLS policy
-- only compared auth.uid() with the row owner. A suspended student could
-- therefore keep reading and writing their own rows through the Data API
-- for up to an hour.
--
-- Fix, in two database-level layers that read profiles.account_status on
-- every request (so suspension and reactivation take effect at once):
--
--   1. RLS: a RESTRICTIVE policy on every table in schema public, for the
--      authenticated role: `not private.is_suspended()`. Restrictive
--      policies are ANDed with the permissive ones, so a suspended caller
--      matches no row for select, insert, update or delete.
--   2. Functions: security-definer functions bypass RLS, so PostgREST runs
--      private.reject_suspended_request() before every request (its
--      db-pre-request hook); it refuses a suspended caller with 42501
--      before any table or function is reached.
--
-- Staff accounts cannot be suspended (admin_set_student_status only accepts
-- student-only accounts), so owner/admin access is unaffected. anon is
-- unaffected (no user). Tests: supabase/tests/database/21_suspension.test.sql
-- and src/server/owner/suspension.integration.test.ts.

-- ---------------------------------------------------------------------------
-- 1. The check
-- ---------------------------------------------------------------------------
create or replace function private.is_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.account_status = 'suspended'
    from public.profiles p
    where p.id = (select auth.uid())
  ), false);
$$;
revoke all on function private.is_suspended() from public;
grant execute on function private.is_suspended() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. RLS: restrictive policy on every public table
-- ---------------------------------------------------------------------------
-- A pgTAP test checks that every table in schema public carries this policy,
-- so a table added by a later migration must add it too.
do $$
declare
  t text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
    order by c.relname
  loop
    execute format(
      'create policy "Suspended accounts have no access" on public.%I as restrictive '
      'for all to authenticated using (not (select private.is_suspended())) '
      'with check (not (select private.is_suspended()))',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Every Data API request: refuse a suspended caller before anything runs
-- ---------------------------------------------------------------------------
create or replace function private.reject_suspended_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_suspended() then
    raise exception 'account suspended'
      using errcode = '42501', hint = 'This account is suspended.';
  end if;
end;
$$;
revoke all on function private.reject_suspended_request() from public;
grant execute on function private.reject_suspended_request() to anon, authenticated, service_role;

-- PostgREST reads its in-database configuration from the authenticator
-- role and reloads it on this notification.
alter role authenticator set pgrst.db_pre_request = 'private.reject_suspended_request';
notify pgrst, 'reload config';
