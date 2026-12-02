-- Attempts: track-specific marking, server-side grading, deadlines and RLS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 's1@example.test', '{}', now(), now()),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 's2@example.test', '{}', now(), now());

-- Grading mirrors the engine ------------------------------------------------------
select is(private.grade('{"type":"mcq_single","correct":"B"}', '{"selected":["b"]}'), true, 'mcq single, case-insensitive');
select is(private.grade('{"type":"mcq_single","correct":"B"}', '{"selected":["A","B"]}'), false, 'mcq single with two picks is wrong');
select is(private.grade('{"type":"mcq_multi","correct":["A","C"]}', '{"selected":["C","A"]}'), true, 'mcq multi, order-free');
select is(private.grade('{"type":"integer","value":11.5}', '{"value":12}'), true, 'an integer key rounds half away from zero');
select is(private.grade('{"type":"integer","value":12}', '{"value":11.6}'), false, 'a non-integer entry is wrong, not rounded for the student');
select is(private.grade('{"type":"numerical","value":9.81,"tolerance":{"rel":0.01}}', '{"value":9.8}'), true, 'numerical within tolerance');
select is(private.grade('{"type":"numerical","value":9.81}', '{"value":9.5}'), false, 'numerical default 1% tolerance');
select is(private.grade('{"type":"numerical","value":0,"tolerance":{"abs":0.01}}', '{"value":0.005}'), true, 'absolute tolerance');
select is(private.grade('{"type":"integer","value":3}', null), null::boolean, 'no answer is ungraded');

-- Marking is per track --------------------------------------------------------------
select is_empty($$ select 1 from public.marking_schemes s join public.exam_tracks t on t.id = s.track_id where t.code = 'CBSE' $$,
  'CBSE has no official marking scheme (Sample Question Papers not collected)');
select ok((select bool_and(source_id is not null and source_section is not null) from public.marking_schemes where is_official),
  'every official scheme cites its bulletin');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select throws_ok($$ select public.start_attempt('CBSE', 'exam', null, null, 5, 30) $$,
  '22023', null, 'no exam mode without an official pattern');
select lives_ok($$ select public.start_attempt('JEE_MAIN', 'exam', null, null, 50, 30) $$, 'a JEE Main exam starts');
select is_empty(
  $$ select 1 from public.attempt_questions q join public.questions qq on qq.id = q.question_id
     join public.exam_attempts a on a.id = q.attempt_id where a.mode = 'exam' and qq.type not in ('mcq_single', 'integer') $$,
  'a JEE Main exam only contains question types its bulletin marks');
select is_empty(
  $$ select 1 from public.attempt_questions q join public.exam_attempts a on a.id = q.attempt_id
     where a.mode = 'exam' and (q.marking ->> 'correct')::numeric <> 4 $$,
  'JEE Main exam questions carry +4/-1 marking');
select throws_ok($$ insert into public.exam_attempts (user_id, track_id, mode, title) select 'a1111111-1111-4111-8111-111111111111', id, 'practice', 'x' from public.exam_tracks limit 1 $$,
  '42501', null, 'students cannot insert attempts directly');
select is_empty($$ select 1 from public.question_answers $$, 'students still cannot read keys');

-- Practice: graded at once, locked, key revealed ---------------------------------------
create temporary table t_ids (attempt_id uuid, aq uuid, key jsonb) on commit drop;
grant all on t_ids to authenticated;
reset role;
create temporary table t_att on commit drop as
  select public.start_attempt('NEET_UG', 'practice', 'physics', null, 3, null) as id;
insert into t_ids
  select a.id, q.id, k.key
  from t_att s
  join public.exam_attempts a on a.id = s.id
  join public.attempt_questions q on q.attempt_id = a.id
  join public.question_answers k on k.question_id = q.question_id
  order by q.position limit 1;
-- start_attempt ran as postgres above; hand the attempt to the student.
update public.exam_attempts set user_id = 'a1111111-1111-4111-8111-111111111111' where id = (select attempt_id from t_ids);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select is(
  (select (public.save_response(aq, '{}'::jsonb,
     case when key ->> 'type' like 'mcq%' then jsonb_build_object('selected', jsonb_build_array(key ->> 'correct'))
          else jsonb_build_object('value', (key ->> 'value')::numeric) end) ->> 'is_correct')::boolean from t_ids),
  true, 'a correct practice answer is graded correct and returns the key');
select throws_ok($$ select public.save_response((select aq from t_ids), '{}'::jsonb, '{"value": 1}') $$,
  '22023', null, 'a revealed practice answer cannot be changed');

-- Another student sees nothing and cannot answer ------------------------------------------
select set_config('request.jwt.claims', '{"sub": "b2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.exam_attempts $$, 'students cannot see other students'' attempts');
select throws_ok($$ select public.save_response((select aq from t_ids), '{}'::jsonb, '{"value": 1}') $$,
  'P0002', null, 'students cannot answer in another student''s attempt');
select throws_ok($$ select * from public.attempt_review((select attempt_id from t_ids)) $$,
  'P0002', null, 'students cannot review another student''s attempt');

-- Deadlines are enforced on server time ----------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "a1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
reset role;
update public.exam_attempts set started_at = now() - interval '2 hours', deadline_at = now() - interval '1 hour'
  where mode = 'exam';
set local role authenticated;
select throws_ok(
  $$ select public.save_response((select q.id from public.attempt_questions q join public.exam_attempts a on a.id = q.attempt_id
                                  where a.mode = 'exam' limit 1), '{}'::jsonb, '{"value": 1}') $$,
  '22023', null, 'answers after the deadline are rejected');
select is(
  (select (public.submit_attempt(id) ->> 'unanswered')::int > 0 from public.exam_attempts where mode = 'exam'),
  true, 'a late exam is still scored, with unanswered questions');

select * from finish();
rollback;
