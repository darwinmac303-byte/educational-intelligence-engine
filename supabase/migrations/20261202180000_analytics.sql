-- M6: the student's own response events for weakness analysis
-- (docs/AI_ARCHITECTURE.md §8). Raw responses stay the source of truth;
-- statistics are computed on request by the engine (no stats tables yet).
--
-- Security definer so that chapter placement and per-track difficulty are
-- available even for questions no longer visible in the bank, but it only
-- ever returns rows from the caller's own attempts.

create or replace function public.my_response_events(p_track text)
returns table (
  question_id uuid,
  attempt_id uuid,
  mode public.attempt_mode,
  subject_code text,
  chapter_code text,
  chapter_name text,
  answered_at timestamptz,
  is_correct boolean,
  difficulty smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select aq.question_id, a.id, a.mode, ch.subject_code, ch.chapter_code, ch.chapter_name,
         r.answered_at, r.is_correct, m.difficulty
  from public.exam_attempts a
  join public.exam_tracks t on t.id = a.track_id and t.code = p_track
  join public.attempt_questions aq on aq.attempt_id = a.id
  left join public.attempt_responses r on r.attempt_question_id = aq.id
  join public.question_track_map m on m.question_id = aq.question_id and m.track_id = a.track_id
  join lateral (
    select s.code as subject_code, c.code as chapter_code, c.name as chapter_name
    from public.question_topics qt
    join public.topic_track_map ttm on ttm.topic_id = qt.topic_id
    join public.syllabus_versions v on v.id = ttm.version_id and v.track_id = a.track_id
    join public.chapters c on c.id = ttm.chapter_id
    join public.subjects s on s.id = c.subject_id
    where qt.question_id = aq.question_id
    order by v.is_current desc, qt.is_primary desc
    limit 1
  ) ch on true
  where a.user_id = auth.uid()
    -- Graded answers only, plus unanswered questions of closed exams.
    and ((r.graded_at is not null and r.is_correct is not null)
         or (a.mode = 'exam' and a.status <> 'in_progress'));
$$;
revoke all on function public.my_response_events(text) from public, anon;
grant execute on function public.my_response_events(text) to authenticated;

create or replace function public.my_attempt_windows(p_track text)
returns table (attempt_id uuid, mode public.attempt_mode, started_at timestamptz, ended_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.mode, a.started_at, coalesce(a.submitted_at, a.deadline_at)
  from public.exam_attempts a
  join public.exam_tracks t on t.id = a.track_id and t.code = p_track
  where a.user_id = auth.uid();
$$;
revoke all on function public.my_attempt_windows(text) from public, anon;
grant execute on function public.my_attempt_windows(text) to authenticated;
