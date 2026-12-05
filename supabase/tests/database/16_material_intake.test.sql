-- PF-4 intake: private bucket, permissions, hash uniqueness, provenance
-- rules, append-only classification history, closing, audit, and no path
-- into the Knowledge Layer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('c1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'pf4.student@example.test', now(), '{}', now(), now()),
  ('c2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'pf4.contributor@example.test', now(), '{}', now(), now()),
  ('c3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'pf4.content@example.test', now(), '{}', now(), now()),
  ('c4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated',
   'pf4.reviewer@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('c2222222-2222-4222-8222-222222222222', 'contributor'),
  ('c3333333-3333-4333-8333-333333333333', 'content_admin'),
  ('c4444444-4444-4444-8444-444444444444', 'reviewer');

-- Stand-in for a file the storage API stored for the contributor.
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('intake', repeat('a', 64) || '/00000000-0000-4000-8000-000000000001',
        'c2222222-2222-4222-8222-222222222222', '{"size": 1234}');
create temp table kl_before on commit drop as select count(*) as n from public.knowledge_entries;
create temp table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select is((select public from storage.buckets where id = 'intake'), false, 'the intake bucket is private');

-- Student ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "c1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select is_empty($$ select 1 from storage.objects where bucket_id = 'intake' $$,
  'students cannot see intake files');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id)
  values ('intake', repeat('d', 64) || '/00000000-0000-4000-8000-000000000009', 'c1111111-1111-4111-8111-111111111111') $$, '42501', null,
  'students cannot add intake files');
select throws_ok($$ select public.admin_material_uploads() $$, '42501', null,
  'students cannot list uploads');
select throws_ok($$ select * from public.material_uploads $$, '42501', null,
  'the uploads table is closed to clients');

-- Contributor: uploads ---------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "c2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*) from storage.objects where bucket_id = 'intake' and name like repeat('a', 64) || '/%')::int, 1,
  'intake staff can see intake files');
select throws_ok($$ select public.register_material_upload(
  repeat('a', 64) || '/00000000-0000-4000-8000-000000000001', repeat('a', 64), 1234,
  'application/pdf', 'bulletin.pdf', 'third_party_verified', 'coaching site') $$,
  '22023', null, 'an upload cannot claim to be verified third-party');
select throws_ok($$ select public.register_material_upload(
  repeat('a', 64) || '/00000000-0000-4000-8000-000000000001', repeat('e', 64), 1234,
  'application/pdf', 'bulletin.pdf', 'official', 'nta.ac.in') $$,
  '22023', 'The stored name does not match the file hash', 'the name must start with the claimed hash');
select throws_ok($$ select public.register_material_upload(
  repeat('a', 64) || '/00000000-0000-4000-8000-000000000001', repeat('a', 64), 999,
  'application/pdf', 'bulletin.pdf', 'official', 'nta.ac.in') $$,
  '22023', 'The uploaded file was not found in the intake store', 'the stored size must match');
select throws_ok($$ select public.register_material_upload(
  repeat('b', 64) || '/00000000-0000-4000-8000-000000000002', repeat('b', 64), 1234,
  'application/pdf', 'bulletin.pdf', 'official', 'nta.ac.in') $$,
  '22023', null, 'a file that is not in the store cannot be registered');
insert into ids select 'u1', public.register_material_upload(
  repeat('a', 64) || '/00000000-0000-4000-8000-000000000001', repeat('A', 64), 1234,
  'application/pdf', 'bulletin.pdf', 'official', 'nta.ac.in', '2026-11-01', 'All rights reserved');
select is((public.admin_material_upload((select id from ids where name = 'u1')) ->> 'intake_status'),
  'uploaded', 'a new upload is only "uploaded"');
select is((public.admin_material_upload((select id from ids where name = 'u1')) -> 'classification' ->> 'provenance'),
  'official', 'the claimed provenance is recorded as classification version 1');
select is(public.material_upload_by_sha(repeat('a', 64)), (select id from ids where name = 'u1'),
  'a duplicate is found by its hash (case-insensitive)');
select throws_ok($$ select public.classify_material_upload((select id from ids where name = 'u1'),
  'official', 'exam_document', 'bulletin', array['JEE_MAIN'], '{}', '{}', null, null, null) $$,
  '42501', null, 'a contributor cannot classify');

-- Content admin: classification -------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "c3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select throws_ok($$ select public.classify_material_upload((select id from ids where name = 'u1'),
  'third_party_verified', 'coaching_material', 'solutions', '{}', '{}', '{}', 'looks fine', null, null) $$,
  '22023', null, 'verified third-party needs a written comparison');
select throws_ok($$ select public.classify_material_upload((select id from ids where name = 'u1'),
  'third_party_verified', 'coaching_material', 'solutions', '{}', '{}', '{}',
  'Compared all forty items with the official key; every one agrees.', null, null) $$,
  '22023', null, 'verified third-party also names the official document it was compared with');
select throws_ok($$ select public.classify_material_upload((select id from ids where name = 'u1'),
  'official', 'exam_document', 'bulletin', array['NOPE'], '{}', '{}', null, null, null) $$,
  '22023', 'Unknown exam tracks: NOPE', 'unknown tracks are refused');
select is(public.classify_material_upload((select id from ids where name = 'u1'),
  'official', 'exam_document', 'bulletin', array['JEE_MAIN'], array['11', '12'], array['physics'], null, null, 'bulletin'),
  2, 'a classification is a new version');
select is((public.admin_material_upload((select id from ids where name = 'u1')) ->> 'intake_status'),
  'awaiting_rights', 'classifying moves an upload to awaiting rights, not to approved');
select is(jsonb_array_length(public.admin_material_upload((select id from ids where name = 'u1')) -> 'history'),
  2, 'earlier classifications are kept');

reset role;
select throws_ok($$ update public.material_upload_classifications set notes = 'x' $$, '42501', null,
  'classification history is append-only, even for the database owner');
select throws_ok($$ update public.material_uploads set sha256 = repeat('c', 64) $$, '42501', null,
  'the stored file of an upload is fixed');

-- Closing -------------------------------------------------------------------------
reset role;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values ('c5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated',
        'pf4.contributor2@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values ('c5555555-5555-4555-8555-555555555555', 'contributor');
delete from auth.users where id = 'c2222222-2222-4222-8222-222222222222';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "c5555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select throws_ok($$ select public.close_material_upload((select id from ids where name = 'u1'), 'withdrawn', 'uploader is gone now') $$,
  '42501', null, 'once the uploader account is deleted, another contributor still cannot withdraw');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "c4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select throws_ok($$ select public.close_material_upload((select id from ids where name = 'u1'), 'withdrawn', 'not mine to withdraw') $$,
  '42501', null, 'a reviewer who did not upload cannot withdraw');
select lives_ok($$ select public.close_material_upload((select id from ids where name = 'u1'), 'rejected', 'out of scope for EIE') $$,
  'a reviewer can reject with a reason');

reset role;
select ok((select count(*) from public.audit_log where entity in ('material_uploads', 'material_upload_classifications')
           and entity_id is not null) >= 4, 'intake changes are audited');
select is((select count(*) from public.knowledge_entries), (select n from kl_before),
  'nothing in the intake workflow writes to the Knowledge Layer');

select lives_ok($$ delete from auth.users where id = 'c3333333-3333-4333-8333-333333333333' $$,
  'the account that classified an upload can still be deleted');

select * from finish();
rollback;
