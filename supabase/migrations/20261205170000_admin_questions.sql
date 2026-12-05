-- PF-5, first slice: a read-only question bank for staff
-- (docs/architecture/PLATFORM_ARCHITECTURE.md §6, PF-5).
--
-- Two functions, both security definer and both checking a question
-- permission (questions.edit, questions.review or questions.publish):
--   admin_questions  list with filters and keyset paging
--   admin_question   one question with options, key, explanations,
--                    placements, source and review decisions
-- Nothing is written. Review decisions are shown without reviewer
-- identities (only "by me"); the audit log holds who did what.
-- Visibility matches the existing question RLS: content staff (content
-- admins, reviewers, super admins) see every question and its key; a
-- contributor (questions.edit only) sees only the questions they wrote.

create or replace function private.may_see_question(q_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_content_staff()
      or (q_created_by is not null and q_created_by = (select auth.uid()));
$$;
revoke all on function private.may_see_question(uuid) from public;

create or replace function private.can_see_questions()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('questions.edit')
      or private.has_permission('questions.review')
      or private.has_permission('questions.publish');
$$;
revoke all on function private.can_see_questions() from public;
grant execute on function private.can_see_questions() to authenticated;

create or replace function public.admin_questions(
  p_state public.workflow_state default null,
  p_origin public.content_origin default null,
  p_track text default null,
  p_search text default null,
  p_limit integer default 50,
  p_before timestamptz default null,
  p_before_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  term text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not private.can_see_questions() then
    raise exception 'questions permission required' using errcode = '42501';
  end if;
  if term is not null and char_length(term) > 100 then
    raise exception 'Search for at most 100 characters' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'code', q.code, 'type', q.type, 'origin', q.origin,
      'workflow_state', q.workflow_state, 'rights_status', q.rights_status,
      'version', q.version, 'created_at', q.created_at,
      'stem_preview', left(q.stem, 200),
      'tracks', coalesce((select jsonb_agg(t.code order by t.code)
                          from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
                          where m.question_id = q.id), '[]'::jsonb),
      'verification', (select a.verification from public.question_answers a where a.question_id = q.id),
      'independent_approvals', private.independent_approvals(q.id))
      order by q.created_at desc, q.id desc)
    from (
      select * from public.questions q
      where private.may_see_question(q.created_by)
        and (p_state is null or q.workflow_state = p_state)
        and (p_origin is null or q.origin = p_origin)
        and (p_track is null or exists (
              select 1 from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
              where m.question_id = q.id and t.code = p_track))
        and (term is null or q.code ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%'
             or q.stem ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%')
        and (p_before is null or (q.created_at, q.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
      order by q.created_at desc, q.id desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) q
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_question(p_question uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q public.questions;
begin
  if not private.can_see_questions() then
    raise exception 'questions permission required' using errcode = '42501';
  end if;
  select * into q from public.questions where id = p_question;
  if not found or not private.may_see_question(q.created_by) then
    raise exception 'Unknown question' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'id', q.id, 'code', q.code, 'type', q.type, 'stem', q.stem, 'origin', q.origin,
    'official_exam_ref', q.official_exam_ref,
    'has_generation_record', q.generation_record is not null,
    'rights_status', q.rights_status, 'workflow_state', q.workflow_state, 'version', q.version,
    'content_hash', q.content_hash, 'created_at', q.created_at, 'updated_at', q.updated_at,
    'created_by_me', q.created_by = (select auth.uid()),
    'source', (select jsonb_build_object('code', s.code, 'title', s.title, 'tier', s.tier)
               from public.sources s where s.id = q.source_id),
    'options', coalesce((select jsonb_agg(jsonb_build_object('label', o.label, 'body', o.body)
                                          order by o.sort_order, o.label)
                         from public.question_options o where o.question_id = q.id), '[]'::jsonb),
    'answer', (select jsonb_build_object('key', a.key, 'verification', a.verification,
                                         'verification_detail', a.verification_detail)
               from public.question_answers a where a.question_id = q.id),
    'explanations', coalesce((select jsonb_agg(jsonb_build_object(
                                'body', e.body, 'method_label', e.method_label,
                                'workflow_state', e.workflow_state,
                                'has_reference_solution', e.reference_solution is not null)
                                order by e.created_at)
                              from public.explanations e where e.question_id = q.id), '[]'::jsonb),
    'tracks', coalesce((select jsonb_agg(jsonb_build_object(
                          'code', t.code, 'name', t.name, 'difficulty', m.difficulty,
                          'difficulty_source', m.difficulty_source) order by t.code)
                        from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
                        where m.question_id = q.id), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(jsonb_build_object(
                          'code', tp.code, 'name', tp.name, 'chapter', c.name, 'subject', s.name,
                          'is_primary', qt.is_primary, 'classified_by', qt.classified_by)
                          order by qt.is_primary desc, tp.code)
                        from public.question_topics qt
                        join public.topics tp on tp.id = qt.topic_id
                        join public.chapters c on c.id = tp.chapter_id
                        join public.subjects s on s.id = c.subject_id
                        where qt.question_id = q.id), '[]'::jsonb),
    'independent_approvals', private.independent_approvals(q.id),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object(
                           'decision', r.decision, 'notes', r.notes, 'created_at', r.created_at,
                           'by_me', r.reviewer = (select auth.uid()),
                           'by_author', r.reviewer is not distinct from q.created_by)
                           order by r.created_at)
                         from public.question_reviews r where r.question_id = q.id), '[]'::jsonb));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_questions(public.workflow_state, public.content_origin, text, text, integer, timestamptz, uuid)',
    'public.admin_question(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
