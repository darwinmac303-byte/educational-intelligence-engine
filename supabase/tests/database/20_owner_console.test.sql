-- Owner console (20261210100000_owner_console.sql): students cannot reach any
-- owner/admin function, admins cannot touch owner privileges or elevate
-- themselves, student A cannot see student B, role changes take effect at
-- once, and every privileged write is audited.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

insert into auth.users (id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('b1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'oc.student.a@example.test', '{"full_name": "Student A"}', now(), now(), now()),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'oc.student.b@example.test', '{"full_name": "Student B"}', now(), now(), now()),
  ('b3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'oc.owner@example.test', '{}', now(), now(), now()),
  ('b4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated',
   'oc.admin@example.test', '{}', now(), now(), now()),
  ('b5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated',
   'oc.support@example.test', '{}', now(), now(), now());
-- Sign-up gave everyone the student role; staff get theirs here.
insert into public.user_roles (user_id, role) values
  ('b3333333-3333-4333-8333-333333333333', 'super_admin'),
  ('b4444444-4444-4444-8444-444444444444', 'content_admin'),
  ('b5555555-5555-4555-8555-555555555555', 'support');
insert into public.student_track_enrollments (user_id, track_id, is_primary)
select 'b2222222-2222-4222-8222-222222222222', id, true from public.exam_tracks where code = 'NEET_UG';

-- Student A --------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select is(public.my_account_status(), 'active'::public.account_status, 'a student reads their own status');
select throws_ok($$ select public.admin_students() $$, '42501', null, 'a student cannot list students');
select throws_ok($$ select public.admin_student('b2222222-2222-4222-8222-222222222222') $$, '42501', null,
  'a student cannot open another student');
select throws_ok($$ select public.admin_set_student_status('b2222222-2222-4222-8222-222222222222', 'suspended', 'test') $$,
  '42501', null, 'a student cannot suspend anyone');
select throws_ok($$ select public.admin_staff() $$, '42501', null, 'a student cannot list staff');
select throws_ok($$ select public.admin_find_account('oc.owner@example.test') $$, '42501', null,
  'a student cannot look up accounts');
select throws_ok($$ select public.admin_grant_role('b1111111-1111-4111-8111-111111111111', 'super_admin') $$,
  '42501', null, 'a student cannot make themselves owner');
select throws_ok($$ select public.admin_grant_role('b1111111-1111-4111-8111-111111111111', 'content_admin') $$,
  '42501', null, 'a student cannot make themselves an admin');
select throws_ok($$ insert into public.user_roles (user_id, role) values ('b1111111-1111-4111-8111-111111111111', 'super_admin') $$,
  '42501', null, 'a student cannot insert a role row directly');
select throws_ok($$ update public.profiles set account_status = 'active' where id = 'b1111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'account_status is not client-writable');
select throws_ok($$ select public.admin_set_feature_flag('ads.enabled', true) $$, '42501', null,
  'a student cannot change platform settings');
select throws_ok($$ select public.admin_curriculum('CBSE') $$, '42501', null,
  'a student cannot open curriculum management');
select throws_ok($$ select public.admin_content_inventory() $$, '42501', null,
  'a student cannot read the content inventory');
select is((select count(*) from public.profiles where id = 'b2222222-2222-4222-8222-222222222222')::int, 0,
  'student A cannot read student B''s profile');
select is((select count(*) from public.student_track_enrollments where user_id = 'b2222222-2222-4222-8222-222222222222')::int, 0,
  'student A cannot read student B''s enrolments');
select is((select count(*) from public.exam_attempts where user_id <> 'b1111111-1111-4111-8111-111111111111')::int, 0,
  'student A sees no one else''s attempts');

-- Content admin (an admin without owner permissions) ---------------------------
select set_config('request.jwt.claims',
  '{"sub": "b4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_grant_role('b4444444-4444-4444-8444-444444444444', 'super_admin') $$,
  '42501', null, 'an admin cannot promote themselves to owner');
select throws_ok($$ select public.admin_grant_role('b4444444-4444-4444-8444-444444444444', 'support') $$,
  '42501', null, 'an admin cannot add a role to themselves');
select throws_ok($$ select public.admin_revoke_role('b3333333-3333-4333-8333-333333333333', 'super_admin') $$,
  '42501', null, 'an admin cannot demote the owner');
select throws_ok($$ select public.admin_staff() $$, '42501', null, 'an admin cannot manage staff');
select throws_ok($$ select public.admin_students() $$, '42501', null,
  'a content admin cannot list individual students');
select throws_ok($$ select public.admin_set_feature_flag('ads.enabled', true) $$, '42501', null,
  'an admin cannot change platform settings (owner only)');
select ok((public.admin_curriculum('CBSE') ->> 'track') is not null, 'a content admin opens curriculum management');
select ok(public.admin_content_inventory() ? 'questions_by_track_state', 'a content admin reads the content inventory');
select throws_ok(
  $$ select public.admin_confirm_syllabus_version((select id from public.syllabus_versions limit 1), 'x') $$,
  '42501', null, 'confirming a syllabus is owner-only');

-- Support ----------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select ok((select bool_or(r ->> 'id' = 'b1111111-1111-4111-8111-111111111111')
           from jsonb_array_elements(public.admin_students('oc.student') -> 'rows') r),
  'support finds a student by e-mail');
select is((select count(*) from jsonb_array_elements(public.admin_students('oc.') -> 'rows') r
           where r ->> 'id' in ('b3333333-3333-4333-8333-333333333333', 'b4444444-4444-4444-8444-444444444444',
                                'b5555555-5555-4555-8555-555555555555'))::int, 0,
  'staff accounts never appear in the student list');
select is((select count(*) from jsonb_array_elements(public.admin_students('%') -> 'rows'))::int, 0,
  'a LIKE wildcard is searched literally');
select is(public.admin_student('b2222222-2222-4222-8222-222222222222') -> 'enrollments' -> 0 ->> 'track_code', 'NEET_UG',
  'support opens one student with their exam context');
select ok(not (public.admin_student('b2222222-2222-4222-8222-222222222222') ? 'date_of_birth'),
  'the date of birth is never returned');
select throws_ok($$ select public.admin_student('b3333333-3333-4333-8333-333333333333') $$, 'P0002', null,
  'a staff account is not a student record');
select throws_ok($$ select public.admin_set_student_status('b1111111-1111-4111-8111-111111111111', 'suspended', '') $$,
  '22023', null, 'suspending needs a reason');
select throws_ok($$ select public.admin_set_student_status('b3333333-3333-4333-8333-333333333333', 'suspended', 'nope') $$,
  'P0002', null, 'support cannot suspend the owner');
select throws_ok($$ select public.admin_set_student_status('b5555555-5555-4555-8555-555555555555', 'suspended', 'self') $$,
  '42501', null, 'nobody changes their own status');
select is(public.admin_set_student_status('b1111111-1111-4111-8111-111111111111', 'suspended', 'Synthetic test of suspension'),
  'suspended'::public.account_status, 'support suspends a student');
select throws_ok($$ select public.admin_grant_role('b1111111-1111-4111-8111-111111111111', 'support') $$,
  '42501', null, 'support cannot grant roles');

reset role;
select is((select account_status from public.profiles where id = 'b1111111-1111-4111-8111-111111111111'),
  'suspended'::public.account_status, 'the profile is suspended');
select is((select banned_until from auth.users where id = 'b1111111-1111-4111-8111-111111111111'),
  timestamptz '2999-12-31 00:00:00+00', 'the auth user is banned (no new sign-in or refresh)');
select is((select count(*) from public.audit_log where action = 'students.status_changed'
           and entity_id = 'b1111111-1111-4111-8111-111111111111'
           and actor_id = 'b5555555-5555-4555-8555-555555555555')::int, 1,
  'the suspension is audited with its actor');
select ok((select count(*) from public.audit_log where action = 'students.viewed'
           and actor_id = 'b5555555-5555-4555-8555-555555555555') >= 1,
  'opening a student record is audited');

-- Owner ------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select ok((select bool_or(s ->> 'id' = 'b5555555-5555-4555-8555-555555555555')
           from jsonb_array_elements(public.admin_staff()) s), 'the owner lists staff');
select is(public.admin_find_account('OC.STUDENT.B@example.test') ->> 'id', 'b2222222-2222-4222-8222-222222222222',
  'exact e-mail lookup is case-insensitive');
select is(public.admin_find_account('oc.student'), null, 'a partial e-mail finds nothing');
select throws_ok($$ select public.admin_grant_role('b2222222-2222-4222-8222-222222222222', 'super_admin') $$,
  '42501', null, 'even the owner cannot create another owner in the app');
select throws_ok($$ select public.admin_revoke_role('b3333333-3333-4333-8333-333333333333', 'super_admin') $$,
  '42501', null, 'the owner cannot remove their own owner role');
select throws_ok($$ select public.admin_grant_role('b1111111-1111-4111-8111-111111111111', 'reviewer') $$,
  '22023', null, 'a suspended account cannot become staff');
select ok(public.admin_grant_role('b2222222-2222-4222-8222-222222222222', 'reviewer') -> 'roles' @> '[{"role": "reviewer"}]',
  'the owner grants a staff role');

-- The grant takes effect in B's existing session at once (no re-login).
select set_config('request.jwt.claims',
  '{"sub": "b2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is(private.has_permission('admin.access'), true, 'the new role works in the existing session');

select set_config('request.jwt.claims',
  '{"sub": "b3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select is(public.admin_revoke_role('b2222222-2222-4222-8222-222222222222', 'reviewer') -> 'roles', '[]'::jsonb,
  'the owner revokes the role');
select set_config('request.jwt.claims',
  '{"sub": "b2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is(private.has_permission('admin.access'), false, 'the revocation takes effect at once');

select set_config('request.jwt.claims',
  '{"sub": "b3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select is(public.admin_set_feature_flag('content.fixtures_visible', false), false, 'the owner switches a flag');
select throws_ok($$ select public.admin_confirm_syllabus_version((select id from public.syllabus_versions where status = 'draft' limit 1), 'wrong-code') $$,
  '22023', null, 'confirming a syllabus needs the exact version code typed');

reset role;
select is((select count(*) from public.audit_log where entity = 'user_roles'
           and entity_id = 'b2222222-2222-4222-8222-222222222222'
           and actor_id = 'b3333333-3333-4333-8333-333333333333')::int, 2,
  'grant and revoke are both audited with the owner as actor');

select * from finish();
rollback;
