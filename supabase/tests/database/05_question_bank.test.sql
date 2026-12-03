-- Question bank: provenance constraints, track separation and RLS that keeps
-- answers away from students.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Seeded fixtures ----------------------------------------------------------------
select ok((select count(*) from public.questions) >= 30, 'synthetic fixtures are seeded');
select is_empty($$ select 1 from public.questions where origin <> 'synthetic_fixture' $$,
  'the seed contains only synthetic fixtures');
select is_empty(
  $$ select 1 from public.question_track_map m join public.exam_tracks t on t.id = m.track_id where t.code = 'JEE_ADV' $$,
  'nothing is mapped to JEE Advanced (no syllabus yet)');
select is_empty(
  $$ select 1 from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
     join public.questions q on q.id = m.question_id
     join public.subjects s on s.code = 'mathematics'
     join public.question_topics qt on qt.question_id = q.id
     join public.topics tp on tp.id = qt.topic_id join public.chapters c on c.id = tp.chapter_id
     where t.code = 'NEET_UG' and c.subject_id = s.id $$,
  'no mathematics question is mapped to NEET');
select is_empty(
  $$ select 1 from public.question_answers a join public.explanations e using (question_id)
     where e.reference_solution is not null and a.verification <> 'verified' $$,
  'every fixture with a reference solution has a key verified by computation');

-- Constraints ----------------------------------------------------------------------
select throws_ok(
  $$ update public.questions set workflow_state = 'published', rights_status = 'cleared' where code = 'fx-phy-kin-01' $$,
  '23514', null, 'a synthetic fixture can never be published');
select throws_ok(
  $$ update public.questions set origin = 'owner_authored' where code = 'fx-phy-kin-01' $$,
  '23514', null, 'origin cannot change after intake');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, workflow_state, rights_status, generation_record)
     values ('ai-q', 'integer', 'x', 'ai_generated', repeat('a', 64), 'published', 'cleared', '{}') $$,
  '23514', null, 'an AI-generated question cannot be published without the review tables');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, official_exam_ref)
     values ('o-q', 'integer', 'x', 'owner_authored', repeat('b', 64), '{"exam": "JEE"}') $$,
  '23514', null, 'only official exam questions carry an official exam reference');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, generation_record)
     select 'dup', type, stem, origin, content_hash, generation_record from public.questions where code = 'fx-phy-kin-01' $$,
  '23505', null, 'an exact duplicate (same content hash) is rejected');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, workflow_state)
     values ('p-q', 'integer', 'x', 'owner_authored', repeat('c', 64), 'published') $$,
  '23514', null, 'publishing requires cleared rights');

-- RLS ------------------------------------------------------------------------------
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('66666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'stu2@example.test', '{}', now(), now()),
  ('77777777-7777-4777-8777-777777777777', 'authenticated', 'authenticated', 'admin2@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values ('77777777-7777-4777-8777-777777777777', 'content_admin');

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok($$ select 1 from public.questions $$, '42501', null, 'anonymous visitors cannot read questions');

reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "66666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select ok((select count(*) from public.questions) > 0, 'students see fixtures while the fixture flag is on');
select ok((select count(*) from public.question_options) > 0, 'students see the options of visible questions');
select is_empty($$ select 1 from public.question_answers $$, 'students cannot read answer keys');
select is_empty($$ select 1 from public.explanations $$, 'students cannot read explanations directly');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash) values ('s-q', 'integer', 'x', 'owner_authored', repeat('d', 64)) $$,
  '42501', null, 'students cannot add questions');

reset role;
update public.feature_flags set enabled = false where key = 'content.fixtures_visible';
set local role authenticated;
select is_empty($$ select 1 from public.questions $$, 'students see no fixtures when the flag is off');

select set_config('request.jwt.claims',
  '{"sub": "77777777-7777-4777-8777-777777777777", "role": "authenticated"}', true);
select ok((select count(*) from public.question_answers) > 0, 'content admins read answer keys');
select lives_ok(
  $$ update public.question_track_map set difficulty = 4, difficulty_source = 'authored'
     where question_id = (select id from public.questions where code = 'fx-phy-kin-01')
       and track_id = (select id from public.exam_tracks where code = 'JEE_MAIN') $$,
  'content admins can set a per-track difficulty');

select * from finish();
rollback;
