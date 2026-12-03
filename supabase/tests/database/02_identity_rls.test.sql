-- RLS on the identity tables: a student sees and changes only their own rows;
-- anonymous visitors see nothing private; nobody grants themselves a role.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Two synthetic users. Inserting into auth.users fires private.handle_new_user().
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'student.a@example.test', '{"full_name": "Student A"}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'student.b@example.test', '{}', now(), now());

-- Sign-up trigger ------------------------------------------------------------
select is(
  (select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'Student A', 'sign-up creates a profile with the provider name');
select is(
  (select display_name from public.profiles where id = '22222222-2222-4222-8222-222222222222'),
  null, 'a missing name stays null rather than being invented');
select results_eq(
  $$ select role::text from public.user_roles where user_id = '11111111-1111-4111-8111-111111111111' $$,
  array['student'], 'sign-up grants exactly the student role');
select ok(
  exists (select 1 from public.audit_log where entity = 'user_roles'
          and entity_id = '11111111-1111-4111-8111-111111111111' and action = 'user_roles.insert'),
  'the role grant is written to the audit log');

-- Act as student A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select results_eq(
  $$ select id::text from public.profiles $$,
  array['11111111-1111-4111-8111-111111111111'],
  'a student reads only their own profile');

update public.profiles set display_name = 'Hacked' where id = '22222222-2222-4222-8222-222222222222';
select lives_ok(
  $$ update public.profiles set display_name = 'Student A2', class_level = '12'
     where id = '11111111-1111-4111-8111-111111111111' $$,
  'a student updates their own profile');
select throws_ok(
  $$ update public.profiles set created_at = now() - interval '1 year'
     where id = '11111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'a student cannot write non-editable profile columns');
select throws_ok(
  $$ insert into public.profiles (id) values ('33333333-3333-4333-8333-333333333333') $$,
  '42501', null, 'a student cannot insert profiles');
select throws_ok(
  $$ delete from public.profiles where id = '11111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'a student cannot delete profiles');

select throws_ok($$ select 1 from public.user_roles $$, '42501', null,
  'a student cannot read user_roles');
select throws_ok(
  $$ insert into public.user_roles (user_id, role)
     values ('11111111-1111-4111-8111-111111111111', 'super_admin') $$,
  '42501', null, 'a student cannot grant themselves a role');
select is(private.has_role('student'), true, 'has_role sees the caller''s own student role');
select is(private.has_role('super_admin'), false, 'has_role is false for roles not held');

select throws_ok($$ select 1 from public.audit_log $$, '42501', null,
  'a student cannot read the audit log');

-- Enrolments
select lives_ok(
  $$ insert into public.student_track_enrollments (track_id, target_year, is_primary)
     select id, 2027, true from public.exam_tracks where code = 'JEE_MAIN' $$,
  'a student enrols themselves in a track');
select is(
  (select user_id::text from public.student_track_enrollments limit 1),
  '11111111-1111-4111-8111-111111111111', 'the enrolment is owned by the caller');
select throws_ok(
  $$ insert into public.student_track_enrollments (user_id, track_id)
     select '22222222-2222-4222-8222-222222222222', id from public.exam_tracks where code = 'NEET_UG' $$,
  '42501', null, 'a student cannot enrol someone else');
select throws_ok(
  $$ insert into public.student_track_enrollments (track_id, is_primary)
     select id, true from public.exam_tracks where code = 'CBSE' $$,
  '23505', null, 'a student has at most one primary track');
select throws_ok(
  $$ delete from public.student_track_enrollments $$,
  '42501', null, 'a student cannot delete enrolments');

-- Act as student B ------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.student_track_enrollments $$,
  'student B cannot see student A''s enrolments');
update public.student_track_enrollments set target_year = 2099;
select is(
  (select display_name from public.profiles where id = '22222222-2222-4222-8222-222222222222'),
  null, 'student A''s update attempt did not change student B''s profile');

-- Anonymous -------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok($$ select 1 from public.profiles $$, '42501', null,
  'anonymous visitors cannot read profiles');
select results_eq(
  $$ select code from public.exam_tracks order by sort_order $$,
  array['CBSE', 'JEE_MAIN', 'JEE_ADV', 'NEET_UG'],
  'anonymous visitors can list the four separate exam tracks');

reset role;
select is(
  (select target_year from public.student_track_enrollments
   where user_id = '11111111-1111-4111-8111-111111111111')::int,
  2027, 'student B''s update did not change student A''s enrolment');

select * from finish();
rollback;
