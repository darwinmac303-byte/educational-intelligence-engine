-- Exam integrity: keys of a running exam never leak through practice;
-- repeated submission is idempotent; only published explanations are shown.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('c9999999-9999-4999-8999-999999999999', 'authenticated', 'authenticated', 's9@example.test', '{}', now(), now());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c9999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);

create temp table ex as select public.start_attempt('JEE_MAIN', 'exam', null, null, 5, 60) as id;
create temp table pr as select public.start_attempt('JEE_MAIN', 'practice', null, null, 200) as id;

select is_empty(
  $$ select 1 from public.attempt_questions p join public.attempt_questions e on e.question_id = p.question_id
     where p.attempt_id = (select id from pr) and e.attempt_id = (select id from ex) $$,
  'practice started during an exam contains none of the exam''s questions');

-- A practice attempt started before the exam: its overlapping questions cannot be graded now.
reset role;
create temp table early as
  select q.id as aq from public.attempt_questions q
  where q.attempt_id = (select id from pr) limit 1;
grant select on early to authenticated;
-- Put that question into the running exam to simulate an earlier practice attempt.
insert into public.attempt_questions (attempt_id, question_id, position, marking)
select (select id from ex), q.question_id, 99, '{"correct":4,"incorrect":-1,"unanswered":0}'
from public.attempt_questions q where q.id = (select aq from early);
set local role authenticated;
select throws_ok(
  $$ select public.save_response((select aq from early), '{}', '{"selected":["A"]}') $$,
  '22023', null, 'practice refuses to grade (and reveal) a question that is in a running exam');
select is_empty(
  $$ select 1 from public.attempt_review((select id from pr)) r
     join public.attempt_questions q on q.id = r.attempt_question_id
     where q.id = (select aq from early) $$,
  'practice review hides keys of questions in a running exam');

-- Submitting twice, including after expiry, returns the same result.
select lives_ok($$ select public.submit_attempt((select id from ex)) $$, 'the exam submits');
select lives_ok($$ select public.submit_attempt((select id from ex)) $$, 'a second submit is harmless');
reset role;
update public.exam_attempts set status = 'expired' where id = (select id from ex);
set local role authenticated;
select lives_ok($$ select public.submit_attempt((select id from ex)) $$, 'submitting an expired exam again does not fail');

-- Open-attempt cap.
select lives_ok($$ select public.start_attempt('NEET_UG', 'practice', null, null, 3) from generate_series(1, 4) $$,
  'up to five attempts can be open');
select throws_ok($$ select public.start_attempt('NEET_UG', 'practice', null, null, 3) $$,
  '22023', null, 'a sixth open attempt is refused');

-- Draft explanations are not shown (fixtures are, while the fixture flag is on).
reset role;
select is((select count(*)::int from public.explanations e join public.questions q on q.id = e.question_id
           where q.origin <> 'synthetic_fixture' and private.visible_explanation(q.id) is not null
             and e.workflow_state <> 'published'), 0,
  'no unpublished explanation of a real question is visible');

select * from finish();
rollback;
