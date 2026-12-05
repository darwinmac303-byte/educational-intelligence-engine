-- PF-1 admin access: permissions come from roles, students hold none, the
-- caller sees only their own access, and the audit log opens to audit.read
-- holders only (and stays append-only for them).
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'pf1.student@example.test', '{}', now(), now()),
  ('a2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'pf1.admin@example.test', '{}', now(), now()),
  ('a3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'pf1.support@example.test', '{}', now(), now()),
  ('a4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated',
   'pf1.content@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('a2222222-2222-4222-8222-222222222222', 'super_admin'),
  ('a3333333-3333-4333-8333-333333333333', 'support'),
  ('a4444444-4444-4444-8444-444444444444', 'content_admin');
insert into public.audit_log (action, entity, entity_id) values ('curriculum.update', 'chapters', 'x');


select is(private.role_permissions('student'), array[]::text[],
  'the student role grants no admin permission');
select ok('admin.access' = any (private.role_permissions('support')),
  'support may enter the admin surface');
select ok(not ('audit.read' = any (private.role_permissions('support'))),
  'support cannot read the audit log');
select ok(not ('students.read_detail' = any (private.role_permissions('analyst'))),
  'analyst never sees individual students');
select ok(not ('exams.configure' = any (private.role_permissions('content_admin'))),
  'only super_admin holds exams.configure (ADR-033 pending)');

-- Student ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "a1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select is((select permissions from public.my_access()), array[]::text[],
  'a student has no permissions');
select is((select roles::text[] from public.my_access()), array['student'],
  'a student sees only their own role');
select is(private.has_permission('admin.access'), false, 'a student cannot enter the admin surface');
select throws_ok($$ select * from public.admin_audit_log() $$, '42501', null,
  'a student cannot read the audit log through the admin function');

-- Support ---------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "a3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select ok((select 'students.read_detail' = any (permissions) from public.my_access()),
  'support holds students.read_detail');
select is(private.has_permission('students.read_detail'), true, 'has_permission agrees for support');
select throws_ok($$ select * from public.admin_audit_log() $$, '42501', null,
  'support cannot read the audit log');

-- Content admin: audit.read, but no rows about people ---------------------------
select set_config('request.jwt.claims',
  '{"sub": "a4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select ok((select count(*) from public.admin_audit_log(200, null, 'chapters')) > 0,
  'a content admin reads content audit rows');
select is((select count(*) from public.admin_audit_log(200, null, 'user_roles'))::int, 0,
  'a content admin cannot list role grants (student sign-ups) through the log');

-- Owner -----------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "a2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select ok((select count(*) from public.admin_audit_log(10)) > 0, 'super_admin reads the audit log');
select ok((select count(*) from public.admin_audit_log(200, null, 'user_roles')) > 0,
  'super_admin reads role grants');
select is(private.has_permission('exams.configure'), true, 'has_permission agrees for super_admin');
select is((select count(*) from public.admin_audit_log(500))::int <= 200, true,
  'the page size is capped at 200');
select throws_ok($$ select 1 from public.audit_log $$, '42501', null,
  'even an admin cannot select the table directly');

-- Signed in, no role rows ---------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "a5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select is((select permissions from public.my_access()), array[]::text[],
  'a user without any role row gets empty permissions');

-- Anonymous -------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.my_access() $$, '42501', null,
  'anonymous visitors cannot call my_access');

select * from finish();
rollback;
