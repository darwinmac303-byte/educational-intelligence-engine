-- Exam integrity and grading fixes from the stabilisation review (2026-12-02).
--   * Practice could reveal the keys of questions in a running exam: practice
--     now excludes them, refuses to grade them, and review hides them; exams
--     prefer questions whose key the student has not seen.
--   * Submitting an expired exam twice raised a duplicate-key error.
--   * save_response's "mark expired" update was rolled back by its own raise.
--   * Integer answers: a non-integer entry is wrong (it was rounded for the
--     student, so 2.6 scored for a key of 3).
--   * Only published explanations reach students (fixtures while the fixture
--     flag is on); drafts were shown.
--   * At most 5 open attempts per student.
-- Tests: supabase/tests/database/09_exam_integrity.test.sql.

-- Questions in the student's exams that are still running (before the
-- deadline plus the 60-second grace).
create or replace function private.running_exam_questions(p_user uuid)
returns table (question_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select q.question_id
  from public.exam_attempts a
  join public.attempt_questions q on q.attempt_id = a.id
  where a.user_id = p_user and a.mode = 'exam' and a.status = 'in_progress'
    and now() <= a.deadline_at + interval '60 seconds';
$$;
revoke all on function private.running_exam_questions(uuid) from public;

-- Whether the student has already seen this question's key.
create or replace function private.key_seen(p_user uuid, p_question uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.exam_attempts a
    join public.attempt_questions q on q.attempt_id = a.id
    left join public.attempt_responses r on r.attempt_question_id = q.id
    where a.user_id = p_user and q.question_id = p_question
      and (a.status <> 'in_progress' or r.locked)
  );
$$;
revoke all on function private.key_seen(uuid, uuid) from public;

-- The explanation a student may see: published, or a fixture's while the
-- fixture flag is on.
create or replace function private.visible_explanation(p_question uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e.body
  from public.explanations e
  join public.questions q on q.id = e.question_id
  where e.question_id = p_question
    and (e.workflow_state = 'published'
         or (q.origin = 'synthetic_fixture' and private.flag_enabled('content.fixtures_visible')))
  order by e.created_at
  limit 1;
$$;
revoke all on function private.visible_explanation(uuid) from public;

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
      -- The candidate enters an integer; a non-integer entry is wrong, not
      -- rounded for them. The key itself is rounded half away from zero.
      v := (normalized ->> 'value')::numeric;
      if v <> trunc(v) then return false; end if;
      return v = round((key ->> 'value')::numeric);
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
  if (select count(*) from public.exam_attempts
      where user_id = uid and status = 'in_progress'
        and (mode = 'practice' or now() <= deadline_at + interval '60 seconds')) >= 5 then
    raise exception 'Finish or submit an open attempt before starting another (at most 5 open)'
      using errcode = '22023';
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
    -- Practice never includes a question from the student's running exam
    -- (practice reveals keys). An exam prefers questions whose key the
    -- student has not seen yet.
    select p.question_id, p.qtype,
           case when p_mode = 'exam' and private.key_seen(uid, p.question_id) then 1 else 0 end + random() as r
    from private.track_question_pool(track.id, p_subject, p_chapter) p
    where p_mode = 'exam'
       or p.question_id not in (select question_id from private.running_exam_questions(uid))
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
    raise exception 'Time is up for this exam' using errcode = '22023';
  end if;
  if att.mode = 'practice'
     and aq.question_id in (select question_id from private.running_exam_questions(uid)) then
    raise exception 'This question is in an exam you have not submitted yet' using errcode = '22023';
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
      'explanation', private.visible_explanation(aq.question_id));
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
  if att.status <> 'in_progress' then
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
           private.visible_explanation(q.question_id)
    from public.attempt_questions q
    join public.question_answers a on a.question_id = q.question_id
    left join public.attempt_responses r on r.attempt_question_id = q.id
    where q.attempt_id = att.id
      and (att.status <> 'in_progress' or (att.mode = 'practice' and r.locked))
      and q.question_id not in (select question_id from private.running_exam_questions(auth.uid()))
    order by q.position;
end;
$$;

