-- Suspension enforcement (20261210110000_suspension_enforcement.sql): a
-- suspended student loses access to their own rows at once, even with a JWT
-- issued before the suspension (the claims below are reused unchanged across
-- suspend and reactivate, exactly like an existing session), and gets it back
-- on reactivation. Owner/admin access and A/B isolation are unchanged.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('c1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'sx.student.a@example.test', '{"full_name": "Student A"}', now(), now(), now()),
  ('c2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'sx.student.b@example.test', '{"full_name": "Student B"}', now(), now(), now()),
  ('c3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'sx.owner@example.test', '{}', now(), now(), now()),
  ('c5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated',
   'sx.support@example.test', '{}', now(), now(), now());
insert into public.user_roles (user_id, role) values
  ('c3333333-3333-4333-8333-333333333333', 'super_admin'),
  ('c5555555-5555-4555-8555-555555555555', 'support');
insert into public.student_track_enrollments (user_id, track_id, is_primary)
select u, id, true from public.exam_tracks,
  (values ('c1111111-1111-4111-8111-111111111111'::uuid), ('c2222222-2222-4222-8222-222222222222'::uuid)) v(u)
where code = 'NEET_UG';

-- Structure ---------------------------------------------------------------------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_policies p
                     where p.schemaname = 'public' and p.tablename = c.relname
                       and p.policyname = 'Suspended accounts have no access'
                       and p.permissive = 'RESTRICTIVE' and p.cmd = 'ALL'
                       and p.roles = '{authenticated}')),
  0, 'every public table carries the restrictive suspension policy');
select ok(
  exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
          where r.rolname = 'authenticator'
            and 'pgrst.db_pre_request=private.reject_suspended_request' = any (s.setconfig)),
  'PostgREST runs private.reject_suspended_request before every request');

-- 1. Active student --------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "c1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select is(private.is_suspended(), false, 'active: not suspended');
select lives_ok($$ select private.reject_suspended_request() $$, 'active: requests are let through');
select is((select count(*)::int from public.profiles), 1, 'active: reads own profile');
select is((select count(*)::int from public.student_track_enrollments), 1, 'active: reads own enrolment');
select is((select count(*)::int from public.profiles where id = 'c2222222-2222-4222-8222-222222222222'), 0,
  'active: still cannot read student B');
select lives_ok($$ update public.profiles set display_name = 'A active' where id = 'c1111111-1111-4111-8111-111111111111' $$,
  'active: can update own profile');
select is((select display_name from public.profiles where id = 'c1111111-1111-4111-8111-111111111111'), 'A active',
  'active: the update took effect');

-- Support suspends student A (A's claims are reused afterwards) ------------------
select set_config('request.jwt.claims',
  '{"sub": "c5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select lives_ok($$ select public.admin_set_student_status('c1111111-1111-4111-8111-111111111111', 'suspended', 'regression test') $$,
  'support suspends student A');
select is(private.is_suspended(), false, 'staff are never suspended by suspending a student');
select is(public.admin_student('c1111111-1111-4111-8111-111111111111') ->> 'account_status', 'suspended',
  'staff can still open the suspended student (owner/admin access unchanged)');

-- 2. Newly suspended student, same claims as before (existing session) -----------
select set_config('request.jwt.claims',
  '{"sub": "c1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select is(private.is_suspended(), true, 'suspended: detected on the very next request');
select throws_ok($$ select private.reject_suspended_request() $$, '42501', 'account suspended',
  'suspended: every Data API request is refused');
select is((select count(*)::int from public.profiles), 0, 'suspended: own profile no longer readable');
select is((select count(*)::int from public.student_track_enrollments), 0, 'suspended: own enrolments no longer readable');
select is((select count(*)::int from public.exam_tracks), 0, 'suspended: even reference tables return nothing');
update public.profiles set display_name = 'A suspended' where id = 'c1111111-1111-4111-8111-111111111111';
select throws_ok(
  $$ insert into public.student_track_enrollments (user_id, track_id, is_primary)
     select 'c1111111-1111-4111-8111-111111111111', id, false from public.exam_tracks where code = 'CBSE' $$,
  '42501', null, 'suspended: cannot insert rows');
select is(public.my_account_status(), 'suspended'::public.account_status,
  'suspended: status function still answers inside the database');

reset role;
select is((select display_name from public.profiles where id = 'c1111111-1111-4111-8111-111111111111'), 'A active',
  'suspended: the update changed nothing');
set local role authenticated;

-- Owner reactivates -----------------------------
select set_config('request.jwt.claims',
  '{"sub": "c3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select is((public.admin_students('sx.student.') ->> 'total')::int, 2, 'owner lists both students');
select lives_ok($$ select public.admin_set_student_status('c1111111-1111-4111-8111-111111111111', 'active', null) $$,
  'owner reactivates student A');
select throws_ok($$ select public.admin_grant_role('c1111111-1111-4111-8111-111111111111', 'super_admin') $$,
  null, null, 'owner role still cannot be granted from the console');

-- Student B is unaffected throughout --------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "c2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*)::int from public.profiles), 1, 'student B reads only their own profile');
select is((select count(*)::int from public.student_track_enrollments), 1, 'student B reads only their own enrolment');

-- 3. Reactivated student, same claims again -------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "c1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select is(private.is_suspended(), false, 'reactivated: not suspended');
select lives_ok($$ select private.reject_suspended_request() $$, 'reactivated: requests are let through');
select is((select count(*)::int from public.profiles), 1, 'reactivated: reads own profile again');
select is((select count(*)::int from public.student_track_enrollments), 1, 'reactivated: reads own enrolment again');
select is((select count(*)::int from public.profiles where id = 'c2222222-2222-4222-8222-222222222222'), 0,
  'reactivated: still cannot read student B');

-- anon: no user, so never "suspended", and RLS still gives nothing --------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select lives_ok($$ select private.reject_suspended_request() $$, 'anonymous requests are not refused by the hook');

select * from finish();
rollback;
