-- PF-2 control-centre data: permission checks, synthetic separation and
-- small-cell suppression; no individual student rows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('b1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'real.one@school.example.in', '{}', now(), now()),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'real.two@school.example.in', '{}', now(), now()),
  ('b3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'demo.1@synthetic.eie.invalid', '{}', now(), now()),
  ('b4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'owner@example.test', '{}', now(), now()),
  ('b5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'analyst@example.test', '{}', now(), now()),
  ('b6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'support@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('b4444444-4444-4444-8444-444444444444', 'super_admin'),
  ('b5555555-5555-4555-8555-555555555555', 'analyst'),
  ('b6666666-6666-4666-8666-666666666666', 'support');

select is((select is_synthetic from public.profiles where id = 'b3333333-3333-4333-8333-333333333333'),
  true, 'reserved-domain sign-ups are marked synthetic');
select is((select is_synthetic from public.profiles where id = 'b1111111-1111-4111-8111-111111111111'),
  false, 'other sign-ups are not synthetic');
select is(private.small_count(0), 0, 'zero is shown');
select is(private.small_count(3), null, 'counts 1 to 4 are suppressed');
select is(private.small_count(5), 5, 'five and above are shown');

-- Owner ------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select ok((select (admin_overview() -> 'accounts' ->> 'real_students') is null
             or (admin_overview() -> 'accounts' ->> 'real_students')::int >= 5),
  'real student counts below five are never shown');
select ok((admin_overview() -> 'accounts' ->> 'synthetic_students')::int >= 1,
  'synthetic students are counted separately');
select is((select count(*) from jsonb_array_elements(admin_overview() -> 'tracks'))::int,
  (select count(*) from public.exam_tracks)::int, 'every track appears in the overview');
select is((admin_overview() -> 'tracks' -> 0) ? 'user_id', false, 'no per-student field is returned');
select ok(jsonb_array_length(admin_exam_tracks()) >= 4, 'the owner reads every exam track');
select ok(admin_knowledge_coverage() ? 'by_store_status', 'the owner reads Knowledge Layer coverage');

-- Analyst: aggregates, never student detail -----------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select ok(admin_overview() ? 'accounts', 'an analyst reads the overview');

-- Support: no overview or knowledge ----------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'support has no overview.read');
select throws_ok($$ select public.admin_knowledge_coverage() $$, '42501', null, 'support has no knowledge.read');

-- Student ----------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ select public.admin_exam_tracks() $$, '42501', null, 'a student cannot read admin exam data');
select throws_ok($$ update public.profiles set is_synthetic = true where id = 'b1111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'a student cannot change their synthetic marker');

select * from finish();
rollback;
