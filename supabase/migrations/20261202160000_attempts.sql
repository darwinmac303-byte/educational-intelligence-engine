-- M5: practice and timed exams. Design: docs/DATABASE_SCHEMA.md §6, ADR-023.
--
--   * Marking is data. Official schemes cite their bulletin; tracks without
--     an official pattern (CBSE today) get no exam mode, and practice there
--     uses the clearly unofficial `practice-default` scheme.
--   * Students never write attempts, responses or results directly. Every
--     write goes through a security definer function that checks ownership,
--     deadlines and order, and grades against the hidden key in SQL. The
--     client sends a normalised answer (option labels, or a number in the
--     answer's unit); the key never leaves the database before grading.
--   * answered_at (device) and received_at (server) are stored separately
--     (APPROVED 2026-11-28). Deadlines are enforced on server time.

create type public.attempt_mode as enum ('practice', 'exam');
create type public.attempt_status as enum ('in_progress', 'submitted', 'expired');
create type public.response_status as enum ('visited', 'answered', 'marked', 'answered_marked');

create table public.marking_schemes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  track_id uuid references public.exam_tracks (id) on delete restrict,
  applies_to public.question_type[] not null check (cardinality(applies_to) > 0),
  correct numeric(6, 2) not null,
  incorrect numeric(6, 2) not null,
  unanswered numeric(6, 2) not null default 0,
  is_official boolean not null,
  source_id uuid references public.sources (id) on delete restrict,
  source_page integer,
  source_section text,
  description text not null,
  created_at timestamptz not null default now(),
  constraint marking_official_needs_source
    check (not is_official or (track_id is not null and source_id is not null and source_section is not null))
);

insert into public.marking_schemes (code, track_id, applies_to, correct, incorrect, unanswered, is_official, description)
values ('practice-default', null, array['mcq_single', 'mcq_multi', 'numerical', 'integer', 'assertion_reason']::public.question_type[],
        1, 0, 0, false,
        'Unofficial practice marking (+1 correct, 0 otherwise) for questions with no official scheme in the track. Never used in exam mode.');

create table public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  mode public.attempt_mode not null,
  status public.attempt_status not null default 'in_progress',
  title text not null,
  filters jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  constraint attempts_deadline_only_for_exams check ((mode = 'exam') = (deadline_at is not null))
);
create index exam_attempts_user_idx on public.exam_attempts (user_id, started_at desc);

create table public.attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exam_attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete restrict,
  position smallint not null check (position >= 1),
  -- Frozen at start: {scheme, correct, incorrect, unanswered, official}.
  marking jsonb not null,
  -- The unit a numerical answer is expected in (not secret; shown to the student).
  answer_unit text,
  unique (attempt_id, position),
  unique (attempt_id, question_id)
);

create table public.attempt_responses (
  attempt_question_id uuid primary key references public.attempt_questions (id) on delete cascade,
  response jsonb,
  normalized jsonb,
  status public.response_status not null default 'visited',
  time_spent_ms integer not null default 0 check (time_spent_ms >= 0),
  client_seq integer not null default 0,
  answered_at timestamptz,
  received_at timestamptz not null default now(),
  is_correct boolean,
  score numeric(6, 2),
  graded_at timestamptz,
  -- Practice answers lock once the key has been shown.
  locked boolean not null default false
);

create table public.attempt_results (
  attempt_id uuid primary key references public.exam_attempts (id) on delete cascade,
  score numeric(8, 2) not null,
  max_score numeric(8, 2) not null,
  correct integer not null,
  incorrect integer not null,
  unanswered integer not null,
  per_subject jsonb not null,
  scored_at timestamptz not null default now(),
  scoring_version text not null
);

-- ---------------------------------------------------------------------------
-- RLS: marking schemes are public reference data; attempts are private.
-- ---------------------------------------------------------------------------
alter table public.marking_schemes enable row level security;
revoke all on table public.marking_schemes from anon, authenticated;
grant select on table public.marking_schemes to anon, authenticated;
grant insert, update, delete on table public.marking_schemes to authenticated;
create policy "Marking schemes are readable" on public.marking_schemes for select to anon, authenticated using (true);
create policy "Content admins insert marking" on public.marking_schemes for insert to authenticated
  with check ((select private.can_manage_content()));
create policy "Content admins update marking" on public.marking_schemes for update to authenticated
  using ((select private.can_manage_content())) with check ((select private.can_manage_content()));
create policy "Content admins delete marking" on public.marking_schemes for delete to authenticated
  using ((select private.can_manage_content()));

alter table public.exam_attempts enable row level security;
alter table public.attempt_questions enable row level security;
alter table public.attempt_responses enable row level security;
alter table public.attempt_results enable row level security;
revoke all on table public.exam_attempts, public.attempt_questions, public.attempt_responses, public.attempt_results
  from anon, authenticated;
-- Read-only for students; all writes go through the functions below.
grant select on table public.exam_attempts, public.attempt_questions, public.attempt_results to authenticated;
-- normalized/is_correct/score are readable; the key is not in these tables.
grant select on table public.attempt_responses to authenticated;

create policy "Students read their attempts" on public.exam_attempts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Students read their attempt questions" on public.attempt_questions for select to authenticated
  using (exists (select 1 from public.exam_attempts a where a.id = attempt_id and a.user_id = (select auth.uid())));
create policy "Students read their responses" on public.attempt_responses for select to authenticated
  using (exists (select 1 from public.attempt_questions q join public.exam_attempts a on a.id = q.attempt_id
                 where q.id = attempt_question_id and a.user_id = (select auth.uid())));
create policy "Students read their results" on public.attempt_results for select to authenticated
  using (exists (select 1 from public.exam_attempts a where a.id = attempt_id and a.user_id = (select auth.uid())));

-- Questions inside a student's own attempt stay readable to them (e.g. a
-- fixture after the fixture flag is turned off, or a later-retired question).
create policy "Students read questions in their attempts" on public.questions for select to authenticated
  using (exists (select 1 from public.attempt_questions q join public.exam_attempts a on a.id = q.attempt_id
                 where q.question_id = questions.id and a.user_id = (select auth.uid())));
create policy "Students read options in their attempts" on public.question_options for select to authenticated
  using (exists (select 1 from public.attempt_questions q join public.exam_attempts a on a.id = q.attempt_id
                 where q.question_id = question_options.question_id and a.user_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- Grading (pure SQL, mirrors src/server/engine/verify.ts for stored types)
-- ---------------------------------------------------------------------------
create or replace function private.grade(key jsonb, normalized jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric;
  expected numeric;
  tol_abs numeric;
  tol_rel numeric;
  picked text[];
  correct text[];
begin
  if normalized is null then
    return null;
  end if;
  case key ->> 'type'
    when 'mcq_single', 'mcq_multi' then
      select coalesce(array_agg(distinct upper(x) order by upper(x)), '{}') into picked
        from jsonb_array_elements_text(coalesce(normalized -> 'selected', '[]'::jsonb)) x;
      if cardinality(picked) = 0 then return null; end if;
      if key ->> 'type' = 'mcq_single' then
        return cardinality(picked) = 1 and picked[1] = upper(key ->> 'correct');
      end if;
      select array_agg(distinct upper(x) order by upper(x)) into correct
        from jsonb_array_elements_text(key -> 'correct') x;
      return picked = correct;
    when 'integer' then
      if jsonb_typeof(normalized -> 'value') <> 'number' then return null; end if;
      -- numeric round() rounds half away from zero, as the JEE bulletin says.
      return round((normalized ->> 'value')::numeric) = round((key ->> 'value')::numeric);
    when 'numerical' then
      if jsonb_typeof(normalized -> 'value') <> 'number' then return null; end if;
      v := (normalized ->> 'value')::numeric;
      expected := (key ->> 'value')::numeric;
      tol_abs := (key #>> '{tolerance,abs}')::numeric;
      tol_rel := (key #>> '{tolerance,rel}')::numeric;
      if tol_abs is null and tol_rel is null then tol_rel := 0.01; end if;
      return (tol_abs is not null and abs(v - expected) <= tol_abs)
          or (tol_rel is not null and abs(v - expected) <= abs(expected) * tol_rel);
    else
      return null;
  end case;
end;
$$;
revoke all on function private.grade(jsonb, jsonb) from public;

-- Questions a student may be given in a track: visible to students, mapped
-- to that track, and placed in a topic of the track's current syllabus.
create or replace function private.track_question_pool(p_track uuid, p_subject text, p_chapter text)
returns table (question_id uuid, qtype public.question_type, subject_code text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (q.id) q.id, q.type, s.code
  from public.questions q
  join public.question_track_map m on m.question_id = q.id and m.track_id = p_track
  join public.question_topics qt on qt.question_id = q.id
  join public.topic_track_map ttm on ttm.topic_id = qt.topic_id
  join public.syllabus_versions v on v.id = ttm.version_id and v.track_id = p_track and v.is_current
  join public.chapters c on c.id = ttm.chapter_id
  join public.subjects s on s.id = c.subject_id
  where (q.workflow_state = 'published'
         or (q.origin = 'synthetic_fixture' and private.flag_enabled('content.fixtures_visible')))
    and (p_subject is null or s.code = p_subject)
    and (p_chapter is null or c.code = p_chapter)
  order by q.id;
$$;
revoke all on function private.track_question_pool(uuid, text, text) from public;

-- ---------------------------------------------------------------------------
-- Student functions
-- ---------------------------------------------------------------------------
create or replace function public.start_attempt(
  p_track text,
  p_mode public.attempt_mode,
  p_subject text default null,
  p_chapter text default null,
  p_count integer default 10,
  p_duration_minutes integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  track public.exam_tracks%rowtype;
  attempt_id uuid;
  n integer;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_count is null or p_count < 1 or p_count > 200 then
    raise exception 'Choose between 1 and 200 questions' using errcode = '22023';
  end if;
  if p_mode = 'exam' and (p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 240) then
    raise exception 'An exam needs a duration between 1 and 240 minutes' using errcode = '22023';
  end if;
  select * into track from public.exam_tracks where code = p_track and is_active;
  if not found then raise exception 'Unknown track' using errcode = 'P0002'; end if;
  if p_mode = 'exam' and not exists (
    select 1 from public.marking_schemes where track_id = track.id and is_official
  ) then
    raise exception 'No official exam pattern is loaded for this track yet; use practice mode'
      using errcode = '22023';
  end if;

  insert into public.exam_attempts (user_id, track_id, mode, title, filters, deadline_at)
  values (
    uid, track.id, p_mode,
    concat_ws(' · ', track.name, initcap(p_mode::text), p_subject, p_chapter),
    jsonb_strip_nulls(jsonb_build_object('subject', p_subject, 'chapter', p_chapter, 'count', p_count,
                                         'duration_minutes', p_duration_minutes)),
    case when p_mode = 'exam' then now() + make_interval(mins => p_duration_minutes) end
  )
  returning id into attempt_id;

  insert into public.attempt_questions (attempt_id, question_id, position, marking, answer_unit)
  select attempt_id, pick.question_id, (row_number() over (order by pick.r))::smallint,
         jsonb_build_object('scheme', ms.code, 'correct', ms.correct, 'incorrect', ms.incorrect,
                            'unanswered', ms.unanswered, 'official', ms.is_official),
         a.key ->> 'unit'
  from (
    select p.question_id, p.qtype, random() as r
    from private.track_question_pool(track.id, p_subject, p_chapter) p
  ) pick
  join public.question_answers a on a.question_id = pick.question_id
  cross join lateral (
    select s.* from public.marking_schemes s
    where pick.qtype = any (s.applies_to)
      and ((s.track_id = track.id and s.is_official)
           or (p_mode = 'practice' and s.code = 'practice-default'))
    order by s.is_official desc
    limit 1
  ) ms
  order by pick.r
  limit p_count;

  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'No questions are available for this selection yet' using errcode = 'P0002';
  end if;
  return attempt_id;
end;
$$;

-- Saves one answer. Practice: graded at once, locked, and the key and
-- explanation are returned. Exam: saved (latest client_seq wins) and graded
-- at submission.
create or replace function public.save_response(
  p_attempt_question uuid,
  p_response jsonb,
  p_normalized jsonb,
  p_status public.response_status default 'answered',
  p_time_spent_ms integer default 0,
  p_client_seq integer default 0,
  p_answered_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  aq public.attempt_questions%rowtype;
  att public.exam_attempts%rowtype;
  prev public.attempt_responses%rowtype;
  answer_key jsonb;
  ok boolean;
  pts numeric;
  answered timestamptz;
  grace constant interval := interval '60 seconds';
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into aq from public.attempt_questions where id = p_attempt_question;
  if not found then raise exception 'Unknown question' using errcode = 'P0002'; end if;
  select * into att from public.exam_attempts where id = aq.attempt_id for update;
  if att.user_id <> uid then raise exception 'Unknown question' using errcode = 'P0002'; end if;
  if att.status <> 'in_progress' then raise exception 'This attempt is closed' using errcode = '22023'; end if;
  if att.mode = 'exam' and now() > att.deadline_at + grace then
    update public.exam_attempts set status = 'expired' where id = att.id;
    raise exception 'Time is up for this exam' using errcode = '22023';
  end if;
  if p_time_spent_ms < 0 or p_time_spent_ms > 86400000 then
    raise exception 'Invalid time spent' using errcode = '22023';
  end if;

  -- Device time is kept only when plausible; otherwise server time is used.
  answered := case
    when p_answered_at is null or p_answered_at > now() + interval '1 minute'
         or p_answered_at < att.started_at - interval '1 minute' then now()
    else p_answered_at end;

  select * into prev from public.attempt_responses where attempt_question_id = aq.id;
  if found and prev.locked then
    raise exception 'This question has already been answered' using errcode = '22023';
  end if;
  if found and p_client_seq < prev.client_seq then
    return jsonb_build_object('saved', false, 'reason', 'stale');
  end if;

  if att.mode = 'practice' and p_normalized is not null then
    select key into answer_key from public.question_answers where question_id = aq.question_id;
    ok := private.grade(answer_key, p_normalized);
    pts := case when ok is null then (aq.marking ->> 'unanswered')::numeric
                when ok then (aq.marking ->> 'correct')::numeric
                else (aq.marking ->> 'incorrect')::numeric end;
  end if;

  insert into public.attempt_responses as r
    (attempt_question_id, response, normalized, status, time_spent_ms, client_seq, answered_at, received_at,
     is_correct, score, graded_at, locked)
  values (aq.id, p_response, p_normalized, p_status, p_time_spent_ms, p_client_seq,
          case when p_normalized is not null then answered end, now(),
          ok, pts, case when ok is not null then now() end,
          att.mode = 'practice' and ok is not null)
  on conflict (attempt_question_id) do update set
    response = excluded.response, normalized = excluded.normalized, status = excluded.status,
    time_spent_ms = excluded.time_spent_ms, client_seq = excluded.client_seq,
    -- The first answer time is kept when an exam answer is edited.
    answered_at = coalesce(r.answered_at, excluded.answered_at),
    received_at = excluded.received_at, is_correct = excluded.is_correct, score = excluded.score,
    graded_at = excluded.graded_at, locked = excluded.locked;

  if att.mode = 'practice' and ok is not null then
    return jsonb_build_object(
      'saved', true, 'is_correct', ok, 'score', pts, 'key', answer_key,
      'explanation', (select e.body from public.explanations e where e.question_id = aq.question_id
                      order by e.created_at limit 1));
  end if;
  return jsonb_build_object('saved', true);
end;
$$;

create or replace function public.submit_attempt(p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  att public.exam_attempts%rowtype;
  res public.attempt_results%rowtype;
  late boolean;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into att from public.exam_attempts where id = p_attempt for update;
  if not found or att.user_id <> uid then raise exception 'Unknown attempt' using errcode = 'P0002'; end if;
  if att.status = 'submitted' then
    select * into res from public.attempt_results where attempt_id = att.id;
    return to_jsonb(res);
  end if;
  late := att.mode = 'exam' and now() > att.deadline_at + interval '60 seconds';

  -- Grade every response against the key (exam answers were not graded yet).
  with g as (
    select r.attempt_question_id, private.grade(a.key, r.normalized) as ok, q.marking
    from public.attempt_responses r
    join public.attempt_questions q on q.id = r.attempt_question_id
    join public.question_answers a on a.question_id = q.question_id
    where q.attempt_id = att.id and r.graded_at is null
  )
  update public.attempt_responses r set
    is_correct = g.ok,
    score = case when g.ok is null then (g.marking ->> 'unanswered')::numeric
                 when g.ok then (g.marking ->> 'correct')::numeric
                 else (g.marking ->> 'incorrect')::numeric end,
    graded_at = now()
  from g
  where r.attempt_question_id = g.attempt_question_id;

  insert into public.attempt_results (attempt_id, score, max_score, correct, incorrect, unanswered, per_subject, scoring_version)
  select att.id,
         coalesce(sum(coalesce(r.score, (q.marking ->> 'unanswered')::numeric)), 0),
         coalesce(sum((q.marking ->> 'correct')::numeric), 0),
         count(*) filter (where r.is_correct),
         count(*) filter (where r.is_correct = false),
         count(*) filter (where r.is_correct is null),
         coalesce((
           select jsonb_object_agg(x.subject, jsonb_build_object('score', x.score, 'max', x.max, 'correct', x.correct, 'total', x.total))
           from (
             select s.code as subject,
                    sum(coalesce(r3.score, (q3.marking ->> 'unanswered')::numeric)) as score,
                    sum((q3.marking ->> 'correct')::numeric) as max,
                    count(*) filter (where r3.is_correct) as correct,
                    count(*) as total
             from public.attempt_questions q3
             left join public.attempt_responses r3 on r3.attempt_question_id = q3.id
             join lateral (
               select distinct on (qt.question_id) c.subject_id
               from public.question_topics qt
               join public.topic_track_map ttm on ttm.topic_id = qt.topic_id
               join public.syllabus_versions v on v.id = ttm.version_id and v.track_id = att.track_id
               join public.chapters c on c.id = ttm.chapter_id
               where qt.question_id = q3.question_id
             ) sub on true
             join public.subjects s on s.id = sub.subject_id
             where q3.attempt_id = att.id
             group by s.code
           ) x), '{}'::jsonb),
         'm5-v1'
  from public.attempt_questions q
  left join public.attempt_responses r on r.attempt_question_id = q.id
  where q.attempt_id = att.id
  returning * into res;

  update public.exam_attempts set status = case when late then 'expired'::public.attempt_status else 'submitted' end,
    submitted_at = now() where id = att.id;
  return to_jsonb(res);
end;
$$;

-- Keys and explanations for a student's own attempt: all of them once the
-- attempt is closed; in practice, only for questions already answered.
create or replace function public.attempt_review(p_attempt uuid)
returns table (attempt_question_id uuid, key jsonb, explanation text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  att public.exam_attempts%rowtype;
begin
  select * into att from public.exam_attempts where id = p_attempt;
  if not found or att.user_id is distinct from auth.uid() then
    raise exception 'Unknown attempt' using errcode = 'P0002';
  end if;
  return query
    select q.id, a.key,
           (select e.body from public.explanations e where e.question_id = q.question_id order by e.created_at limit 1)
    from public.attempt_questions q
    join public.question_answers a on a.question_id = q.question_id
    left join public.attempt_responses r on r.attempt_question_id = q.id
    where q.attempt_id = att.id
      and (att.status <> 'in_progress' or (att.mode = 'practice' and r.locked))
    order by q.position;
end;
$$;

revoke all on function public.start_attempt(text, public.attempt_mode, text, text, integer, integer) from public, anon;
revoke all on function public.save_response(uuid, jsonb, jsonb, public.response_status, integer, integer, timestamptz) from public, anon;
revoke all on function public.submit_attempt(uuid) from public, anon;
revoke all on function public.attempt_review(uuid) from public, anon;
grant execute on function public.start_attempt(text, public.attempt_mode, text, text, integer, integer) to authenticated;
grant execute on function public.save_response(uuid, jsonb, jsonb, public.response_status, integer, integer, timestamptz) to authenticated;
grant execute on function public.submit_attempt(uuid) to authenticated;
grant execute on function public.attempt_review(uuid) to authenticated;
