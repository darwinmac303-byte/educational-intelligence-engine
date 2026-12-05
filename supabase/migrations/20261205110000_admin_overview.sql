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
-- otherwise. Real-student figures are counts of distinct real students
-- (never attempt counts, which can describe one person's activity); a cell
-- of 1 to 4 students is returned as null, and when exactly one cell of a row
-- of cells is suppressed the next-smallest is suppressed too, so a hidden
-- cell cannot be recovered by subtraction (complementary suppression). The
-- real-student total is hidden whenever any per-track enrolment cell is, as
-- the total could otherwise be differenced against the cells. Synthetic
-- accounts are counted separately and never mixed into real figures. No
-- function returns an individual student's row. Live figures can still
-- change by one between two loads; that limit is recorded in ADR-034.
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

-- is_synthetic is decided once, at sign-up. A later email change does not
-- re-evaluate it; confirmations are on and the reserved domains cannot
-- receive mail, so a real person cannot pass as synthetic or the reverse.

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

-- Complementary suppression over one row of cells (see the header).
create or replace function private.suppress_cells(counts bigint[])
returns integer[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  result integer[] := '{}'::integer[];
  hidden integer := 0;
  smallest integer;
  smallest_at integer;
  n integer := coalesce(array_length(counts, 1), 0);
begin
  for i in 1 .. n loop
    if counts[i] between 1 and 4 then
      result[i] := null;
      hidden := hidden + 1;
    else
      result[i] := counts[i]::integer;
    end if;
  end loop;
  if hidden = 1 then
    for i in 1 .. n loop
      if result[i] is not null and result[i] > 0 and (smallest is null or result[i] < smallest) then
        smallest := result[i];
        smallest_at := i;
      end if;
    end loop;
    if smallest_at is not null then
      result[smallest_at] := null;
    end if;
  end if;
  return result;
end;
$$;
revoke all on function private.suppress_cells(bigint[]) from public;

-- Students = confirmed accounts holding the student role and no staff role.
-- Unconfirmed sign-ups are not counted as students.
create or replace function private.student_ids(synthetic boolean)
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.is_synthetic = synthetic
    and u.email_confirmed_at is not null
    and exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'student')
    and not exists (select 1 from public.user_roles r where r.user_id = p.id and r.role <> 'student');
$$;
revoke all on function private.student_ids(boolean) from public;

-- The overview's 7-day window.
create index if not exists exam_attempts_started_at_idx on public.exam_attempts (started_at);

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
  codes text[];
  names text[];
  real_enrolled bigint[];
  syn_enrolled bigint[];
  real_active bigint[];
  syn_active bigint[];
  syn_attempts bigint[];
  real_enrolled_shown integer[];
  real_active_shown integer[];
  real_ids uuid[];
  syn_ids uuid[];
begin
  if not private.has_permission('overview.read') then
    raise exception 'overview.read permission required' using errcode = '42501';
  end if;

  real_ids := array(select id from private.student_ids(false));
  syn_ids := array(select id from private.student_ids(true));

  select
    array_agg(t.code order by t.sort_order),
    array_agg(t.name order by t.sort_order),
    array_agg((select count(*) from public.student_track_enrollments e
               where e.user_id = any (real_ids) and e.track_id = t.id) order by t.sort_order),
    array_agg((select count(*) from public.student_track_enrollments e
               where e.user_id = any (syn_ids) and e.track_id = t.id) order by t.sort_order),
    array_agg((select count(distinct a.user_id) from public.exam_attempts a
               where a.user_id = any (real_ids) and a.track_id = t.id and a.started_at >= now() - interval '7 days') order by t.sort_order),
    array_agg((select count(distinct a.user_id) from public.exam_attempts a
               where a.user_id = any (syn_ids) and a.track_id = t.id and a.started_at >= now() - interval '7 days') order by t.sort_order),
    array_agg((select count(*) from public.exam_attempts a
               where a.user_id = any (syn_ids) and a.track_id = t.id and a.started_at >= now() - interval '7 days') order by t.sort_order)
  into codes, names, real_enrolled, syn_enrolled, real_active, syn_active, syn_attempts
  from public.exam_tracks t;

  real_enrolled_shown := private.suppress_cells(real_enrolled);
  real_active_shown := private.suppress_cells(real_active);

  return jsonb_build_object(
    'generated_at', now(),
    'suppression_threshold', 5,
    'accounts', jsonb_build_object(
      'real_students', case
        when array_position(real_enrolled_shown, null) is not null then null
        else private.small_count(cardinality(real_ids)) end,
      'synthetic_students', cardinality(syn_ids),
      'real_staff', (select count(distinct r.user_id) from public.user_roles r
                     join public.profiles p on p.id = r.user_id
                     where r.role <> 'student' and not p.is_synthetic),
      'synthetic_staff', (select count(distinct r.user_id) from public.user_roles r
                          join public.profiles p on p.id = r.user_id
                          where r.role <> 'student' and p.is_synthetic)
    ),
    'tracks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', codes[i],
        'name', names[i],
        'real_enrolled', real_enrolled_shown[i],
        'synthetic_enrolled', syn_enrolled[i],
        'real_active_7d', real_active_shown[i],
        'synthetic_active_7d', syn_active[i],
        'synthetic_attempts_7d', syn_attempts[i]
      ) order by i)
      from generate_subscripts(codes, 1) as i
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
  );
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
