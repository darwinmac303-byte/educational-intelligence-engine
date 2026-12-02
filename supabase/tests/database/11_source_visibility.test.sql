-- Source registry visibility: official documents public, everything else staff-only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.sources (code, kind, title, publisher, tier) values
  ('t11-restricted-book', 'textbook', 'Synthetic restricted book', 'Synthetic publisher', 'restricted');

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('e1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 't11-student@example.test', '{}', now(), now()),
  ('e2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 't11-admin@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('e2222222-2222-4222-8222-222222222222', 'content_admin');

set local role anon;
select is((select count(*) from public.sources where code = 't11-restricted-book'), 0::bigint,
  'anon cannot see a restricted source');
select ok((select count(*) from public.sources where tier = 'official_public') > 0,
  'anon still sees the official syllabus sources');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select is((select count(*) from public.sources where code = 't11-restricted-book'), 0::bigint,
  'a student cannot see a restricted source');

select set_config('request.jwt.claims', '{"sub": "e2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*) from public.sources where code = 't11-restricted-book'), 1::bigint,
  'a content admin can see it');

select * from finish();
rollback;
