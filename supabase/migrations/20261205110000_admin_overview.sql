-- PF-2 — read-only data for the control centre
-- (docs/architecture/PLATFORM_ARCHITECTURE.md §2.2, §3.3; ADR-034 Proposed).
--
--   profiles.is_synthetic          set at sign-up from the reserved test
--                                  domains; never client-writable
--   private.small_count(n)         small-cell suppression: 1–4 → null
--   public.admin_overview()        overview.read: accounts, activity, content
--   public.admin_exam_tracks()     exams.read: per-track syllabus and bank
--   public.admin_knowledge_coverage()  knowledge.read: Knowledge Layer by
--                                  store, status and track
--
-- Rules: every function checks its permission first and raises 42501
-- otherwise; counts about real students below 5 are returned as null
-- (with a flag) so an aggregate cannot point at a minor; synthetic accounts
-- are counted separately and never mixed into real figures. No function
-- returns an individual student's row.
-- Tests: supabase/tests/database/14_admin_overview.test.sql.

-- ---------------------------------------------------------------------------
-- 1. Synthetic accounts
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column is_synthetic boolean not null default false;
comment on column public.profiles.is_synthetic is
  'True for synthetic (test/demo) accounts. Set at sign-up from the reserved '
  'domains synthetic.eie.invalid and example.test; never client-writable.';
-- The column-level update grant on profiles (identity migration) does not
-- include is_synthetic, so students cannot change it.

create or replace function private.is_synthetic_email(email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(email) ~ '@(synthetic\.eie\.invalid|example\.test)$', false);
$$;
revoke all on function private.is_synthetic_email(text) from public;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
begin
  raw_name := nullif(btrim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), '');

  insert into public.profiles (id, display_name, is_synthetic)
  values (new.id, left(raw_name, 80), private.is_synthetic_email(new.email));

  insert into public.user_roles (user_id, role)
  values (new.id, 'student');

  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;

-- Existing local accounts on the reserved domains.
update public.profiles p
set is_synthetic = true
from auth.users u
where u.id = p.id and private.is_synthetic_email(u.email);

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------
create or replace function private.small_count(n bigint)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when n between 1 and 4 then null else n::integer end;
$$;
revoke all on function private.small_count(bigint) from public;

-- Students = accounts holding the student role and no staff role.
create or replace function private.student_ids(synthetic boolean)
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  where p.is_synthetic = synthetic
    and exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'student')
    and not exists (select 1 from public.user_roles r where r.user_id = p.id and r.role <> 'student');
$$;
revoke all on function private.student_ids(boolean) from public;

-- ---------------------------------------------------------------------------
-- 3. Overview
-- ---------------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not private.has_permission('overview.read') then
    raise exception 'overview.read permission required' using errcode = '42501';
  end if;

  with real_s as (select id from private.student_ids(false)),
       syn_s as (select id from private.student_ids(true)),
       recent as (
         select a.user_id, a.track_id
         from public.exam_attempts a
         where a.started_at >= now() - interval '7 days'
       )
  select jsonb_build_object(
    'generated_at', now(),
    'suppression_threshold', 5,
    'accounts', jsonb_build_object(
      'real_students', private.small_count((select count(*) from real_s)),
      'synthetic_students', (select count(*) from syn_s),
      'staff', (select count(distinct user_id) from public.user_roles where role <> 'student')
    ),
    'activity_7d', jsonb_build_object(
      'real_attempts', private.small_count((select count(*) from recent where user_id in (select id from real_s))),
      'real_active_students', private.small_count((select count(distinct user_id) from recent where user_id in (select id from real_s))),
      'synthetic_attempts', (select count(*) from recent where user_id in (select id from syn_s)),
      'synthetic_active_students', (select count(distinct user_id) from recent where user_id in (select id from syn_s))
    ),
    'tracks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', t.code,
        'name', t.name,
        'real_enrolled', private.small_count((select count(*) from public.student_track_enrollments e
                                               where e.track_id = t.id and e.user_id in (select id from real_s))),
        'synthetic_enrolled', (select count(*) from public.student_track_enrollments e
                               where e.track_id = t.id and e.user_id in (select id from syn_s)),
        'real_attempts_7d', private.small_count((select count(*) from recent r
                                                  where r.track_id = t.id and r.user_id in (select id from real_s))),
        'synthetic_attempts_7d', (select count(*) from recent r
                                  where r.track_id = t.id and r.user_id in (select id from syn_s))
      ) order by t.sort_order)
      from public.exam_tracks t
    ), '[]'::jsonb),
    'questions', jsonb_build_object(
      'total', (select count(*) from public.questions),
      'by_state', coalesce((select jsonb_object_agg(s, n) from (
          select workflow_state::text s, count(*) n from public.questions group by 1) x), '{}'::jsonb),
      'by_origin', coalesce((select jsonb_object_agg(o, n) from (
          select origin::text o, count(*) n from public.questions group by 1) x), '{}'::jsonb)
    ),
    'knowledge', jsonb_build_object(
      'total', (select count(*) from public.knowledge_entries),
      'approved', (select count(*) from public.knowledge_entries where status = 'approved')
    ),
    'sources', jsonb_build_object(
      'sources', (select count(*) from public.sources),
      'documents', (select count(*) from public.source_documents),
      'segments', (select count(*) from public.source_segments)
    )
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Examinations (read-only until ADR-033)
-- ---------------------------------------------------------------------------
create or replace function public.admin_exam_tracks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('exams.read') then
    raise exception 'exams.read permission required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'code', t.code,
      'name', t.name,
      'board', b.name,
      'is_active', t.is_active,
      'syllabus_versions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'code', v.code, 'exam_cycle', v.exam_cycle, 'status', v.status,
          'is_current', v.is_current, 'known_gaps', to_jsonb(v.known_gaps)
        ) order by v.is_current desc, v.code)
        from public.syllabus_versions v where v.track_id = t.id), '[]'::jsonb),
      'chapters_mapped', (select count(distinct m.chapter_id) from public.chapter_track_map m
                          join public.syllabus_versions v on v.id = m.version_id
                          where v.track_id = t.id and v.is_current),
      'questions', (select count(distinct q.question_id) from public.question_track_map q where q.track_id = t.id),
      'questions_published', (select count(distinct q.question_id) from public.question_track_map q
                              join public.questions qq on qq.id = q.question_id
                              where q.track_id = t.id and qq.workflow_state = 'published'),
      'marking_schemes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'code', ms.code, 'correct', ms.correct, 'incorrect', ms.incorrect,
          'unanswered', ms.unanswered, 'is_official', ms.is_official,
          'question_types', to_jsonb(ms.applies_to), 'description', ms.description
        ) order by ms.code)
        from public.marking_schemes ms where ms.track_id = t.id), '[]'::jsonb)
    ) order by t.sort_order)
    from public.exam_tracks t
    join public.education_boards b on b.id = t.board_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_exam_tracks() from public, anon;
grant execute on function public.admin_exam_tracks() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Knowledge Layer coverage
-- ---------------------------------------------------------------------------
create or replace function public.admin_knowledge_coverage()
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
    'by_store_status', coalesce((
      select jsonb_agg(jsonb_build_object('store', store, 'status', status, 'count', n) order by store, status)
      from (select store::text, status::text, count(*) n from public.knowledge_entries group by 1, 2) x
    ), '[]'::jsonb),
    'by_track', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name,
        'entries', (select count(distinct m.entry_id) from public.knowledge_track_map m where m.track_id = t.id),
        'chapters', (select count(distinct m.chapter_id) from public.knowledge_track_map m where m.track_id = t.id)
      ) order by t.sort_order)
      from public.exam_tracks t
    ), '[]'::jsonb),
    'knowledge_version', (select max(knowledge_version) from public.knowledge_entries)
  );
end;
$$;
revoke all on function public.admin_knowledge_coverage() from public, anon;
grant execute on function public.admin_knowledge_coverage() to authenticated;
