-- PF-5, first slice: the read-only question bank for staff.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('f1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'pf5.student@example.test', now(), '{}', now(), now()),
  ('f2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'pf5.contributor@example.test', now(), '{}', now(), now()),
  ('f4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'pf5.reviewer@example.test', now(), '{}', now(), now()),
  ('f6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'pf5.rights@example.test', now(), '{}', now(), now()),
  ('f3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'pf5.content@example.test', now(), '{}', now(), now()),
  ('f5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'pf5.support@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('f2222222-2222-4222-8222-222222222222', 'contributor'),
  ('f4444444-4444-4444-8444-444444444444', 'reviewer'),
  ('f6666666-6666-4666-8666-666666666666', 'rights_manager'),
  ('f3333333-3333-4333-8333-333333333333', 'content_admin'),
  ('f5555555-5555-4555-8555-555555555555', 'support');
-- Three more synthetic questions with the same created_at, for keyset paging ties.
insert into public.questions (code, type, stem, origin, generation_record, content_hash, created_at)
select 'pf5-tie-' || n, 'integer', 'Tie ' || n, 'synthetic_fixture', '{"by": "test"}', repeat(n::text, 64),
       '2030-01-01T00:00:00.123456+00'
from generate_series(1, 3) n;

-- A synthetic draft written by the contributor, with options, a key and a review.
insert into public.questions (code, type, stem, origin, generation_record, content_hash, created_by)
values ('pf5-q1', 'mcq_single', 'Synthetic PF-5 stem about 50% of a value_x', 'synthetic_fixture',
        '{"by": "test"}', repeat('7', 64), 'f3333333-3333-4333-8333-333333333333');
insert into public.question_options (question_id, label, body, sort_order)
select id, l, 'Option ' || l, n from public.questions, (values ('A', 0), ('B', 1)) v(l, n) where code = 'pf5-q1';
insert into public.question_answers (question_id, key)
select id, '{"type": "mcq_single", "correct": "B"}' from public.questions where code = 'pf5-q1';
insert into public.question_track_map (question_id, track_id, difficulty, difficulty_source)
select q.id, t.id, 2, 'heuristic' from public.questions q, public.exam_tracks t
where q.code = 'pf5-q1' and t.code = 'JEE_MAIN';
update public.questions set workflow_state = 'in_review' where code = 'pf5-q1';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "f4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select public.review_question(id, public.admin_question(id) ->> 'version_hash', 'approve', 'Checked the key.')
from public.questions where code = 'pf5-q1';
select set_config('request.jwt.claims', '', true);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "f1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_questions() $$, '42501', null, 'students cannot list the question bank');
select throws_ok($$ select public.admin_question((select id from public.questions where code = 'pf5-q1')) $$,
  '42501', null, 'students cannot open a staff question view');

select set_config('request.jwt.claims', '{"sub": "f6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_questions() $$, '42501', null,
  'a rights manager without question permissions cannot list questions');

select set_config('request.jwt.claims', '{"sub": "f5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_questions() $$, '42501', null, 'support staff cannot list questions');

-- Contributors have no draft or key access under RLS, so none here either.
select set_config('request.jwt.claims', '{"sub": "f2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_questions() $$, '42501', null, 'a contributor cannot list the bank');
select throws_ok($$ select public.admin_question((select id from public.questions where code = 'pf5-q1')) $$,
  '42501', null, 'a contributor cannot open a question with its key');

select set_config('request.jwt.claims', '{"sub": "f3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select ok(jsonb_array_length(public.admin_questions()) >= 5, 'a content admin lists every question');
select is((select string_agg(e ->> 'code', ',') from jsonb_array_elements(
             public.admin_questions(p_search => 'pf5-tie', p_limit => 1)) e)
          || ',' || (select string_agg(e ->> 'code', ',') from jsonb_array_elements(public.admin_questions(
             p_search => 'pf5-tie', p_limit => 1,
             p_before => (public.admin_questions(p_search => 'pf5-tie', p_limit => 1) -> 0 ->> 'created_at')::timestamptz,
             p_before_id => (public.admin_questions(p_search => 'pf5-tie', p_limit => 1) -> 0 ->> 'id')::uuid)) e),
  (select string_agg(code, ',' order by id desc) from (select code, id from public.questions where code like 'pf5-tie-%' order by id desc limit 2) x),
  'keyset paging walks rows with the same created_at without gaps or repeats');
select is(jsonb_array_length(public.admin_questions(p_search => 'pf5-q1')), 1, 'search by code');
select is(jsonb_array_length(public.admin_questions(p_search => '50%')), 1,
  'search text is literal (% is not a wildcard)');
select is(jsonb_array_length(public.admin_questions(p_search => 'value_x')), 1, 'underscore is literal too');
select is(jsonb_array_length(public.admin_questions(p_search => 'pf5', p_track => 'NEET_UG')), 0, 'track filter');
select is(public.admin_questions(p_search => 'pf5', p_track => 'JEE_MAIN') -> 0 -> 'tracks', '["JEE_MAIN"]'::jsonb,
  'the list shows the question''s tracks');
select is(jsonb_array_length(public.admin_questions(p_state => 'published', p_search => 'pf5')), 0, 'state filter');
select throws_ok($$ select public.admin_questions(p_search => repeat('x', 101)) $$, '22023', null,
  'search text is bounded');
select is(public.admin_question((select id from public.questions where code = 'pf5-q1')) -> 'answer' -> 'key' ->> 'correct', 'B',
  'staff see the key');

select set_config('request.jwt.claims', '{"sub": "f4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select is(public.admin_question((select id from public.questions where code = 'pf5-q1')) -> 'reviews' -> 0 -> 'by_me', 'true'::jsonb,
  'a reviewer sees their own decision marked');
select ok(not (public.admin_question((select id from public.questions where code = 'pf5-q1')) -> 'reviews' -> 0 ? 'reviewer'),
  'reviewer identities are not returned');

select * from finish();
rollback;
