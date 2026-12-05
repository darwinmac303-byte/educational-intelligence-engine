-- PF-1 — permissions for the admin control centre (ADR-034, Proposed;
-- docs/architecture/PLATFORM_ARCHITECTURE.md §3.2).
--
-- Pages and services check named permissions, never roles. The mapping from
-- role to permissions lives here and, identically, in
-- src/server/authz/permissions.ts; a unit test compares the two.
--
--   private.role_permissions(role)  the permissions one role grants
--   private.has_permission(text)    does the caller hold that permission
--   public.my_access()              the caller's roles and permissions (for
--                                   the admin layout guard); security definer
--                                   because students cannot read user_roles
--
--   public.admin_audit_log(...)     audit log for holders of audit.read
-- Tests: supabase/tests/database/13_admin_access.test.sql.

create or replace function private.role_permissions(r public.app_role)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case r
    -- BEGIN ROLE PERMISSIONS (mirrored in src/server/authz/permissions.ts)
    when 'student' then array[]::text[]
    when 'contributor' then array['admin.access', 'knowledge.read', 'exams.read', 'questions.edit', 'uploads.create']
    when 'reviewer' then array['admin.access', 'knowledge.read', 'exams.read', 'engine.read', 'questions.review', 'uploads.review']
    when 'senior_reviewer' then array['admin.access', 'knowledge.read', 'exams.read', 'engine.read', 'questions.review', 'uploads.review']
    when 'rights_manager' then array['admin.access', 'knowledge.read', 'exams.read', 'audit.read', 'rights.manage', 'uploads.classify']
    when 'content_admin' then array['admin.access', 'overview.read', 'knowledge.read', 'exams.read', 'engine.read', 'audit.read', 'curriculum.manage', 'questions.edit', 'questions.publish', 'uploads.create', 'uploads.classify']
    when 'support' then array['admin.access', 'students.read_summary', 'students.read_detail', 'students.manage_access']
    when 'analyst' then array['admin.access', 'overview.read', 'knowledge.read', 'exams.read', 'engine.read', 'students.read_summary']
    when 'super_admin' then array['admin.access', 'overview.read', 'audit.read', 'students.read_summary', 'students.read_detail', 'students.manage_access', 'curriculum.manage', 'knowledge.read', 'uploads.create', 'uploads.classify', 'uploads.review', 'rights.manage', 'questions.edit', 'questions.review', 'questions.publish', 'exams.read', 'exams.configure', 'engine.read', 'settings.manage', 'roles.manage']
    -- END ROLE PERMISSIONS
    else array[]::text[]
  end;
$$;
revoke all on function private.role_permissions(public.app_role) from public;
grant execute on function private.role_permissions(public.app_role) to authenticated, service_role;

create or replace function private.has_permission(required text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and required = any (private.role_permissions(ur.role))
  );
$$;
revoke all on function private.has_permission(text) from public;
grant execute on function private.has_permission(text) to authenticated, service_role;

-- The caller's own roles and permissions; empty arrays for anon or a user with no role.
create or replace function public.my_access()
returns table (roles public.app_role[], permissions text[])
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(array_agg(distinct ur.role order by ur.role), array[]::public.app_role[]),
    coalesce(
      (select array_agg(distinct p order by p)
       from public.user_roles u2, unnest(private.role_permissions(u2.role)) p
       where u2.user_id = (select auth.uid())),
      array[]::text[]
    )
  from public.user_roles ur
  where ur.user_id = (select auth.uid())
    and (select auth.uid()) is not null;
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- Audit log: staff holding audit.read read it through this function, newest
-- first, with keyset pagination. The table itself stays closed to every
-- client role (pgTAP 02 checks that a student is refused outright).
-- Rows about people (role grants, which include every student sign-up, and
-- student records or views of them) are returned only to holders of
-- roles.manage, so content staff with audit.read cannot list student accounts
-- through the log (data minimisation, PLATFORM_ARCHITECTURE §3.3).
create or replace function public.admin_audit_log(
  p_limit integer default 50,
  p_before_id bigint default null,
  p_entity text default null
)
returns setof public.audit_log
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('audit.read') then
    raise exception 'audit.read permission required' using errcode = '42501';
  end if;
  return query
    select a.*
    from public.audit_log a
    where (p_before_id is null or a.id < p_before_id)
      and (p_entity is null or a.entity = p_entity)
      and (
        a.entity not in ('user_roles', 'profiles', 'student_track_enrollments', 'students')
        or private.has_permission('roles.manage')
      )
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke all on function public.admin_audit_log(integer, bigint, text) from public, anon;
grant execute on function public.admin_audit_log(integer, bigint, text) to authenticated;
