-- PF-2 control-centre data: permission checks, synthetic separation,
-- small-cell and complementary suppression; no individual student rows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Seven confirmed real students: one in NEET with seven attempts, six in CBSE
-- with one attempt each (the review's reproduction case).
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select ('c0000000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
       'real.' || n || '@school.example.in', now(), '{}', now(), now()
from generate_series(1, 7) n;
-- An unconfirmed real sign-up, a synthetic student and three staff.
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('c0000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'bot@spam.example.in', null, '{}', now(), now()),
  ('b3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'demo.1@synthetic.eie.invalid', now(), '{}', now(), now()),
  ('b4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'owner@example.test', now(), '{}', now(), now()),
  ('b5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'analyst@example.test', now(), '{}', now(), now()),
  ('b6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'support@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('b4444444-4444-4444-8444-444444444444', 'super_admin'),
  ('b5555555-5555-4555-8555-555555555555', 'analyst'),
  ('b6666666-6666-4666-8666-666666666666', 'support');

insert into public.student_track_enrollments (user_id, track_id)
select 'c0000000-0000-4000-8000-000000000001', id from public.exam_tracks where code = 'NEET_UG';
insert into public.student_track_enrollments (user_id, track_id)
select ('c0000000-0000-4000-8000-00000000000' || n)::uuid, t.id
from generate_series(2, 7) n, public.exam_tracks t where t.code = 'CBSE';

insert into public.exam_attempts (user_id, track_id, mode, title)
select 'c0000000-0000-4000-8000-000000000001', t.id, 'practice', 'p'
from generate_series(1, 7), public.exam_tracks t where t.code = 'NEET_UG';
insert into public.exam_attempts (user_id, track_id, mode, title)
select ('c0000000-0000-4000-8000-00000000000' || n)::uuid, t.id, 'practice', 'p'
from generate_series(2, 7) n, public.exam_tracks t where t.code = 'CBSE';

-- Helpers ------------------------------------------------------------------------
select is((select is_synthetic from public.profiles where id = 'b3333333-3333-4333-8333-333333333333'),
  true, 'reserved-domain sign-ups are marked synthetic');
select is((select is_synthetic from public.profiles where id = 'c0000000-0000-4000-8000-000000000001'),
  false, 'other sign-ups are not synthetic');
select is(private.small_count(3), null, 'a single count of 1 to 4 is suppressed');
select is(private.suppress_cells(array[0, 3, 10, 20]::bigint[]), array[0, null, null, 20],
  'one hidden cell takes the next-smallest with it');
select is(private.suppress_cells(array[2, 3, 10]::bigint[]), array[null, null, 10],
  'two hidden cells protect each other');
select is(private.suppress_cells(array[0, 6, 7]::bigint[]), array[0, 6, 7], 'nothing is hidden without need');

-- Owner --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);

create temporary table ov on commit drop as
select jsonb_array_elements(public.admin_overview() -> 'tracks') t;

select is((select t ->> 'real_active_7d' from ov where t ->> 'code' = 'NEET_UG'), null,
  'one real student''s activity is hidden, however many attempts');
select is((select t ->> 'real_active_7d' from ov where t ->> 'code' = 'CBSE'), null,
  'the next-smallest cell is hidden so the first cannot be recovered');
select is((select t ->> 'real_enrolled' from ov where t ->> 'code' = 'NEET_UG'), null,
  'one real enrolment is hidden');
select is((public.admin_overview() -> 'accounts' ->> 'real_students'), null,
  'the real-student total is hidden while a track cell is hidden');
select ok(not exists (select 1 from ov where t ? 'real_attempts_7d'),
  'no real attempt count is published');
select ok((public.admin_overview() -> 'accounts' ->> 'synthetic_students')::int >= 1,
  'synthetic students are counted separately');
select is((select count(*) from ov)::int, (select count(*) from public.exam_tracks)::int,
  'every track appears in the overview');
select ok(not exists (select 1 from ov where t ? 'user_id'), 'no per-student field is returned');
select ok(jsonb_array_length(public.admin_exam_tracks()) >= 4, 'the owner reads every exam track');
select ok(public.admin_knowledge_coverage() ? 'by_store_status', 'the owner reads Knowledge Layer coverage');

-- Analyst ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select ok(public.admin_overview() ? 'accounts', 'an analyst reads the overview');
select throws_ok($$ select private.suppress_cells(array[1]::bigint[]) $$, '42501', null,
  'signed-in users cannot call the private helpers');

-- Support ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'support has no overview.read');
select throws_ok($$ select public.admin_knowledge_coverage() $$, '42501', null, 'support has no knowledge.read');

-- Student ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_exam_tracks() $$, '42501', null, 'a student cannot read admin exam data');
select throws_ok($$ update public.profiles set is_synthetic = true where id = 'c0000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'a student cannot change their synthetic marker');

-- Anonymous ----------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'anonymous visitors cannot call admin_overview');
select throws_ok($$ select public.admin_exam_tracks() $$, '42501', null, 'anonymous visitors cannot call admin_exam_tracks');

select * from finish();
rollback;
