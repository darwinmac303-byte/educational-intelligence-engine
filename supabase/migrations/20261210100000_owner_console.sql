-- Owner console: account status, staff role management, student management,
-- platform settings, curriculum and content inventory for /owner
-- (docs/architecture/OWNER_CONSOLE.md; ADR-036, Proposed).
--
-- Reuses the existing RBAC: every function checks a permission from
-- private.role_permissions() (20261205100100_admin_access.sql) and raises
-- 42501 otherwise. No new permission, no new role.
--
--   profiles.account_status          active | suspended; never client-writable
--   public.my_account_status()       the caller's own status
--   public.admin_students(...)       students.read_detail: search student accounts
--   public.admin_student(uuid)       students.read_detail: one student (audited view)
--   public.admin_set_student_status  students.manage_access: suspend / reactivate
--   public.admin_staff()             roles.manage: staff accounts and their roles
--   public.admin_find_account(text)  roles.manage: exact e-mail lookup
--   public.admin_grant_role(...)     roles.manage: grant a staff role
--   public.admin_revoke_role(...)    roles.manage: revoke a staff role
--   public.admin_set_feature_flag    settings.manage: switch a flag, audited
--   public.admin_curriculum(text, uuid)  curriculum.manage: syllabus tree of one track
--   public.admin_confirm_syllabus_version  curriculum.manage + exams.configure
--   public.admin_content_inventory() knowledge.read: content by review state
--
-- Owner rules (security-relevant):
--   * super_admin (the Owner) is never granted or revoked through these
--     functions. Owners are provisioned with the service role only
--     (scripts/dev/provision-account.ts); an admin therefore cannot promote
--     itself or anyone else to owner, and cannot demote an owner.
--   * Nobody changes their own roles or their own account status here.
--   * Only accounts holding the student role and no staff role can be
--     suspended through student management.
--   * Role grants and revokes are audited by the existing user_roles trigger;
--     every other write here inserts its own audit row.
-- Tests: supabase/tests/database/20_owner_console.test.sql.

-- ---------------------------------------------------------------------------
-- 1. Account status
-- ---------------------------------------------------------------------------
create type public.account_status as enum ('active', 'suspended');

alter table public.profiles
  add column account_status public.account_status not null default 'active',
  add column status_changed_at timestamptz,
  add column status_reason text check (status_reason is null or char_length(status_reason) between 3 and 500);
comment on column public.profiles.account_status is
  'Set only by public.admin_set_student_status (students.manage_access). Not client-writable: '
  'the column-level update grant on profiles does not include it.';

create or replace function public.my_account_status()
returns public.account_status
language sql
stable
security definer
set search_path = ''
as $$
  select p.account_status from public.profiles p where p.id = (select auth.uid());
$$;
revoke all on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated;

-- True when the user holds the student role and no staff role.
create or replace function private.is_student_only(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles r where r.user_id = p_user and r.role = 'student')
     and not exists (select 1 from public.user_roles r where r.user_id = p_user and r.role <> 'student');
$$;
revoke all on function private.is_student_only(uuid) from public;

-- Escapes LIKE wildcards in a search term.
create or replace function private.like_escape(term text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_');
$$;
revoke all on function private.like_escape(text) from public;

-- ---------------------------------------------------------------------------
-- 2. Student management
-- ---------------------------------------------------------------------------
create or replace function public.admin_students(
  p_query text default null,
  p_status public.account_status default null,
  p_synthetic boolean default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := nullif(btrim(coalesce(p_query, '')), '');
  lim integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  off integer := greatest(coalesce(p_offset, 0), 0);
  result jsonb;
begin
  if not private.has_permission('students.read_detail') then
    raise exception 'students.read_detail permission required' using errcode = '42501';
  end if;
  if q is not null and char_length(q) > 100 then
    raise exception 'search term too long' using errcode = '22023';
  end if;

  with matched as (
    select p.id, p.display_name, u.email, p.is_synthetic, p.account_status, p.class_level,
           u.created_at, u.last_sign_in_at, (u.email_confirmed_at is not null) as confirmed
    from public.profiles p
    join auth.users u on u.id = p.id
    where private.is_student_only(p.id)
      and (p_status is null or p.account_status = p_status)
      and (p_synthetic is null or p.is_synthetic = p_synthetic)
      and (q is null
           or u.email ilike '%' || private.like_escape(q) || '%'
           or p.display_name ilike '%' || private.like_escape(q) || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from matched),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'display_name', m.display_name,
        'email', m.email,
        'is_synthetic', m.is_synthetic,
        'account_status', m.account_status,
        'class_level', m.class_level,
        'confirmed', m.confirmed,
        'created_at', m.created_at,
        'last_sign_in_at', m.last_sign_in_at,
        'tracks', coalesce((
          select jsonb_agg(t.code order by e.is_primary desc, t.sort_order)
          from public.student_track_enrollments e
          join public.exam_tracks t on t.id = e.track_id
          where e.user_id = m.id), '[]'::jsonb)
      ) order by m.created_at desc, m.id)
      from (select * from matched order by created_at desc, id limit lim offset off) m
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_students(text, public.account_status, boolean, integer, integer) from public, anon;
grant execute on function public.admin_students(text, public.account_status, boolean, integer, integer) to authenticated;

-- One student's account. Volatile because every view is audited
-- (entity 'students', readable only by roles.manage holders).
create or replace function public.admin_student(p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not private.has_permission('students.read_detail') then
    raise exception 'students.read_detail permission required' using errcode = '42501';
  end if;
  if p_user is null or not private.is_student_only(p_user) then
    raise exception 'student not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'email', u.email,
    'is_synthetic', p.is_synthetic,
    'account_status', p.account_status,
    'status_changed_at', p.status_changed_at,
    'status_reason', p.status_reason,
    'class_level', p.class_level,
    -- Date of birth is never returned; only whether the student is a minor.
    'is_minor', case when p.date_of_birth is null then null
                     else p.date_of_birth > (current_date - interval '18 years')::date end,
    'onboarded', p.onboarding_completed_at is not null,
    'confirmed', u.email_confirmed_at is not null,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'enrollments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'track_code', t.code, 'track_name', t.name, 'target_year', e.target_year,
        'is_primary', e.is_primary, 'enrolled_at', e.created_at
      ) order by e.is_primary desc, t.sort_order)
      from public.student_track_enrollments e
      join public.exam_tracks t on t.id = e.track_id
      where e.user_id = p.id), '[]'::jsonb),
    -- Counts only: no responses, answers or scores.
    'attempts', jsonb_build_object(
      'practice', (select count(*) from public.exam_attempts a where a.user_id = p.id and a.mode = 'practice'),
      'exam', (select count(*) from public.exam_attempts a where a.user_id = p.id and a.mode = 'exam'),
      'submitted', (select count(*) from public.exam_attempts a where a.user_id = p.id and a.status = 'submitted'),
      'last_started_at', (select max(a.started_at) from public.exam_attempts a where a.user_id = p.id)
    )
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user;

  insert into public.audit_log (actor_id, action, entity, entity_id)
  values ((select auth.uid()), 'students.viewed', 'students', p_user::text);

  return result;
end;
$$;
revoke all on function public.admin_student(uuid) from public, anon;
grant execute on function public.admin_student(uuid) to authenticated;

-- Suspend or reactivate a student account. Suspension also bans the auth
-- user (no new sign-in, no token refresh) and ends every session; the app
-- checks the status on each request, so a still-valid access token cannot
-- use the app either.
create or replace function public.admin_set_student_status(
  p_user uuid,
  p_status public.account_status,
  p_reason text default null
)
returns public.account_status
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  old_status public.account_status;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.has_permission('students.manage_access') then
    raise exception 'students.manage_access permission required' using errcode = '42501';
  end if;
  if p_user is null or p_status is null then
    raise exception 'user and status are required' using errcode = '22023';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'you cannot change your own account status' using errcode = '42501';
  end if;
  if not private.is_student_only(p_user) then
    raise exception 'student not found' using errcode = 'P0002';
  end if;
  if p_status = 'suspended' and (reason is null or char_length(reason) < 3 or char_length(reason) > 500) then
    raise exception 'a reason of 3 to 500 characters is required to suspend' using errcode = '22023';
  end if;

  select account_status into old_status from public.profiles where id = p_user for update;
  if old_status = p_status then
    return p_status;
  end if;

  update public.profiles
  set account_status = p_status,
      status_changed_at = now(),
      status_reason = case when p_status = 'suspended' then reason end
  where id = p_user;

  if p_status = 'suspended' then
    -- A far-future date, not 'infinity': Supabase Auth cannot read an infinite timestamp.
    update auth.users set banned_until = timestamptz '2999-12-31 00:00:00+00' where id = p_user;
    delete from auth.sessions where user_id = p_user;
  else
    update auth.users set banned_until = null where id = p_user;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (
    (select auth.uid()), 'students.status_changed', 'students', p_user::text,
    jsonb_build_object('account_status', old_status),
    jsonb_build_object('account_status', p_status, 'reason', case when p_status = 'suspended' then reason end)
  );
  return p_status;
end;
$$;
revoke all on function public.admin_set_student_status(uuid, public.account_status, text) from public, anon;
grant execute on function public.admin_set_student_status(uuid, public.account_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Staff (administrator) management — Owner only (roles.manage)
-- ---------------------------------------------------------------------------
create or replace function private.staff_account_json(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'display_name', p.display_name,
    'is_synthetic', coalesce(p.is_synthetic, false),
    'account_status', coalesce(p.account_status, 'active'),
    'confirmed', u.email_confirmed_at is not null,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'role', r.role, 'granted_at', r.granted_at, 'granted_by', r.granted_by
      ) order by r.role)
      from public.user_roles r where r.user_id = u.id and r.role <> 'student'), '[]'::jsonb),
    'is_student', exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'student')
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;
$$;
revoke all on function private.staff_account_json(uuid) from public;

create or replace function public.admin_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('roles.manage') then
    raise exception 'roles.manage permission required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(private.staff_account_json(s.user_id) order by s.first_grant, s.user_id)
    from (
      select r.user_id, min(r.granted_at) as first_grant
      from public.user_roles r
      where r.role <> 'student'
      group by r.user_id
    ) s
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_staff() from public, anon;
grant execute on function public.admin_staff() to authenticated;

-- Exact, case-insensitive e-mail match only: no partial search, so this
-- cannot be used to list accounts.
create or replace function public.admin_find_account(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  if not private.has_permission('roles.manage') then
    raise exception 'roles.manage permission required' using errcode = '42501';
  end if;
  if p_email is null or char_length(btrim(p_email)) not between 3 and 320 then
    raise exception 'a valid e-mail address is required' using errcode = '22023';
  end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(btrim(p_email));
  if uid is null then
    return null;
  end if;
  return private.staff_account_json(uid);
end;
$$;
revoke all on function public.admin_find_account(text) from public, anon;
grant execute on function public.admin_find_account(text) to authenticated;

create or replace function private.check_staff_role_change(p_user uuid, p_role public.app_role)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('roles.manage') then
    raise exception 'roles.manage permission required' using errcode = '42501';
  end if;
  if p_user is null or p_role is null then
    raise exception 'user and role are required' using errcode = '22023';
  end if;
  if p_role = 'super_admin' then
    raise exception 'the owner role is provisioned outside the application' using errcode = '42501';
  end if;
  if p_role = 'student' then
    raise exception 'the student role is not managed here' using errcode = '22023';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'you cannot change your own roles' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function private.check_staff_role_change(uuid, public.app_role) from public;

create or replace function public.admin_grant_role(p_user uuid, p_role public.app_role)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.check_staff_role_change(p_user, p_role);
  if exists (select 1 from public.user_roles r where r.user_id = p_user and r.role = 'super_admin') then
    raise exception 'owner accounts are managed outside the application' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.account_status = 'suspended') then
    raise exception 'a suspended account cannot be given a staff role' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null) then
    raise exception 'the account has not confirmed its e-mail address' using errcode = '22023';
  end if;
  -- The user_roles trigger writes the audit row (actor = caller).
  insert into public.user_roles (user_id, role, granted_by)
  values (p_user, p_role, (select auth.uid()))
  on conflict (user_id, role) do nothing;
  return private.staff_account_json(p_user);
end;
$$;
revoke all on function public.admin_grant_role(uuid, public.app_role) from public, anon;
grant execute on function public.admin_grant_role(uuid, public.app_role) to authenticated;

create or replace function public.admin_revoke_role(p_user uuid, p_role public.app_role)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.check_staff_role_change(p_user, p_role);
  delete from public.user_roles r where r.user_id = p_user and r.role = p_role;
  return private.staff_account_json(p_user);
end;
$$;
revoke all on function public.admin_revoke_role(uuid, public.app_role) from public, anon;
grant execute on function public.admin_revoke_role(uuid, public.app_role) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Platform settings
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_feature_flag(p_key text, p_enabled boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  old_enabled boolean;
begin
  if not private.has_permission('settings.manage') then
    raise exception 'settings.manage permission required' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'enabled is required' using errcode = '22023';
  end if;
  select enabled into old_enabled from public.feature_flags where key = p_key for update;
  if not found then
    raise exception 'unknown feature flag' using errcode = 'P0002';
  end if;
  if old_enabled = p_enabled then
    return p_enabled;
  end if;
  update public.feature_flags set enabled = p_enabled where key = p_key;
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values ((select auth.uid()), 'feature_flags.updated', 'feature_flags', p_key,
          jsonb_build_object('enabled', old_enabled), jsonb_build_object('enabled', p_enabled));
  return p_enabled;
end;
$$;
revoke all on function public.admin_set_feature_flag(text, boolean) from public, anon;
grant execute on function public.admin_set_feature_flag(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Curriculum
-- ---------------------------------------------------------------------------
-- The syllabus of one track: every version, and the tree of one version
-- (the requested one, else the current one, else the newest). Tracks stay
-- separate: a call returns one track only.
create or replace function public.admin_curriculum(p_track text, p_version uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t_id uuid;
  v_id uuid;
begin
  if not private.has_permission('curriculum.manage') then
    raise exception 'curriculum.manage permission required' using errcode = '42501';
  end if;
  select id into t_id from public.exam_tracks where code = p_track;
  if t_id is null then
    raise exception 'track not found' using errcode = 'P0002';
  end if;
  if p_version is not null then
    select id into v_id from public.syllabus_versions where id = p_version and track_id = t_id;
    if v_id is null then
      raise exception 'syllabus version not found' using errcode = 'P0002';
    end if;
  else
    select id into v_id from public.syllabus_versions where track_id = t_id
    order by is_current desc, created_at desc limit 1;
  end if;

  return jsonb_build_object(
    'track', (select jsonb_build_object('code', t.code, 'name', t.name) from public.exam_tracks t where t.id = t_id),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'code', v.code, 'exam_cycle', v.exam_cycle, 'status', v.status,
        'is_current', v.is_current, 'confirmed_on', v.confirmed_on,
        'known_gaps', to_jsonb(v.known_gaps), 'notes', to_jsonb(v.notes),
        'sources', coalesce((
          select jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'url', s.url) order by s.title)
          from public.syllabus_version_sources vs join public.sources s on s.id = vs.source_id
          where vs.version_id = v.id), '[]'::jsonb)
      ) order by v.is_current desc, v.created_at desc)
      from public.syllabus_versions v where v.track_id = t_id), '[]'::jsonb),
    'selected', v_id,
    'units', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', un.code, 'name', un.name, 'class_level', un.class_level,
        'subject_code', sj.code, 'subject_name', sj.name,
        'chapters', coalesce((
          select jsonb_agg(jsonb_build_object(
            'code', c.code, 'name', c.name, 'weight', m.weight,
            'removed', m.is_deleted_from_syllabus,
            'topics', coalesce((
              select jsonb_agg(jsonb_build_object(
                'code', tp.code, 'name', left(tp.name, 300), 'removed', tm.is_deleted_from_syllabus
              ) order by tm.sort_order, tp.code)
              from public.topic_track_map tm join public.topics tp on tp.id = tm.topic_id
              where tm.chapter_map_id = m.id), '[]'::jsonb),
            'questions', (select count(distinct qt.question_id)
                          from public.question_topics qt join public.topics tp2 on tp2.id = qt.topic_id
                          where tp2.chapter_id = c.id)
          ) order by m.sort_order, c.code)
          from public.chapter_track_map m join public.chapters c on c.id = m.chapter_id
          where m.unit_id = un.id), '[]'::jsonb)
      ) order by un.class_level nulls first, sj.sort_order, un.sort_order, un.code)
      from public.syllabus_units un join public.subjects sj on sj.id = un.subject_id
      where un.version_id = v_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_curriculum(text, uuid) from public, anon;
grant execute on function public.admin_curriculum(text, uuid) to authenticated;

-- Confirming a draft syllabus is the Owner's decision (exams.configure is
-- held by super_admin alone). The caller types the version code to confirm.
-- A confirmed version is frozen by the existing triggers; the curriculum
-- audit trigger records the change.
create or replace function public.admin_confirm_syllabus_version(p_version uuid, p_typed_code text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v record;
begin
  if not (private.has_permission('curriculum.manage') and private.has_permission('exams.configure')) then
    raise exception 'curriculum.manage and exams.configure permissions required' using errcode = '42501';
  end if;
  select id, code, status into v from public.syllabus_versions where id = p_version for update;
  if v.id is null then
    raise exception 'syllabus version not found' using errcode = 'P0002';
  end if;
  if v.status <> 'draft' then
    raise exception 'only a draft version can be confirmed' using errcode = '22023';
  end if;
  if p_typed_code is distinct from v.code then
    raise exception 'type the version code exactly to confirm' using errcode = '22023';
  end if;
  update public.syllabus_versions
  set status = 'confirmed', confirmed_on = current_date, confirmed_by = (select auth.uid())
  where id = p_version;
  return 'confirmed';
end;
$$;
revoke all on function public.admin_confirm_syllabus_version(uuid, text) from public, anon;
grant execute on function public.admin_confirm_syllabus_version(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Content inventory
-- ---------------------------------------------------------------------------
create or replace function public.admin_content_inventory()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('knowledge.read') then
    raise exception 'knowledge.read permission required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'questions_by_track_state', coalesce((
      select jsonb_agg(jsonb_build_object('track', x.code, 'state', x.state, 'count', x.n) order by x.sort_order, x.state)
      from (
        select t.code, t.sort_order, q.workflow_state::text as state, count(distinct q.id) as n
        from public.questions q
        join public.question_track_map m on m.question_id = q.id
        join public.exam_tracks t on t.id = m.track_id
        group by 1, 2, 3
      ) x), '[]'::jsonb),
    'questions_by_origin', coalesce((
      select jsonb_object_agg(o, n) from (
        select origin::text o, count(*) n from public.questions group by 1) x), '{}'::jsonb),
    'questions_unmapped', (select count(*) from public.questions q
                           where not exists (select 1 from public.question_track_map m where m.question_id = q.id)),
    'knowledge_by_status', coalesce((
      select jsonb_object_agg(s, n) from (
        select status::text s, count(*) n from public.knowledge_entries group by 1) x), '{}'::jsonb),
    'materials_by_status', coalesce((
      select jsonb_object_agg(s, n) from (
        select intake_status::text s, count(*) n from public.material_uploads group by 1) x), '{}'::jsonb),
    'explanations', (select count(*) from public.explanations)
  );
end;
$$;
revoke all on function public.admin_content_inventory() from public, anon;
grant execute on function public.admin_content_inventory() to authenticated;
