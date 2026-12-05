-- PF-4, third slice: two independent approvals of the exact extracted
-- version; uploader and owner excluded; "reviewed" guarded for every writer;
-- reviewed segments become usable within their licence; no Knowledge Layer
-- writes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('e2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'pf4c.uploader@example.test', now(), '{}', now(), now()),
  ('e3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'pf4c.content@example.test', now(), '{}', now(), now()),
  ('e6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'pf4c.rights@example.test', now(), '{}', now(), now()),
  ('e7777777-7777-4777-8777-777777777777', 'authenticated', 'authenticated', 'pf4c.reviewer1@example.test', now(), '{}', now(), now()),
  ('e8888888-8888-4888-8888-888888888888', 'authenticated', 'authenticated', 'pf4c.reviewer2@example.test', now(), '{}', now(), now()),
  ('e9999999-9999-4999-8999-999999999999', 'authenticated', 'authenticated', 'pf4c.owner@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('e2222222-2222-4222-8222-222222222222', 'super_admin'),
  ('e3333333-3333-4333-8333-333333333333', 'super_admin'),
  ('e6666666-6666-4666-8666-666666666666', 'rights_manager'),
  ('e7777777-7777-4777-8777-777777777777', 'reviewer'),
  ('e8888888-8888-4888-8888-888888888888', 'senior_reviewer'),
  ('e9999999-9999-4999-8999-999999999999', 'reviewer');
insert into private.owner_accounts (user_id) values ('e9999999-9999-4999-8999-999999999999');

insert into public.sources (code, kind, title, publisher, tier) values
  ('pf4c-src', 'textbook', 'Synthetic reviewed notes', 'Synthetic Press', 'open');
insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor,
                             permitted_uses, decided_on) values
  ('pf4c-l', (select id from public.sources where code = 'pf4c-src'), 'open_licence', 'active',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Synthetic Press',
   '{store,display}', current_date);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('intake', repeat('f', 64) || '/00000000-0000-4000-8000-000000000021',
        'e2222222-2222-4222-8222-222222222222', '{"size": 300}');
create temp table kl_before on commit drop as select count(*) as n from public.knowledge_entries;
create temp table ids (name text primary key, id uuid, h text) on commit drop;
grant all on ids to authenticated;

-- The uploader (a super admin, so they hold every permission) uploads.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
insert into ids (name, id) select 'u', public.register_material_upload(
  repeat('f', 64) || '/00000000-0000-4000-8000-000000000021', repeat('f', 64), 300,
  'text/plain', 'review.txt', 'owner_supplied_pending', 'Synthetic source');
select set_config('request.jwt.claims', '{"sub": "e3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select public.classify_material_upload((select id from ids where name = 'u'),
  'owner_supplied_pending', 'iit_foundation', 'notes', '{}', array['8'], '{}', null, null, null);
select set_config('request.jwt.claims', '{"sub": "e6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select public.record_material_rights((select id from ids where name = 'u'),
  (select id from public.sources where code = 'pf4c-src'));

-- Not reviewable before extraction.
select set_config('request.jwt.claims', '{"sub": "e7777777-7777-4777-8777-777777777777", "role": "authenticated"}', true);
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  repeat('0', 64), 'approve', 'Checked every segment.') $$, '22023', null,
  'an upload that is not extracted cannot be reviewed');

select set_config('request.jwt.claims', '{"sub": "e3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select public.record_material_extraction((select id from ids where name = 'u'), 'extracted', '{"name": "t"}', 1, '{}',
  '[{"ordinal": 0, "kind": "text", "content": "Reviewed synthetic paragraph one.", "page_start": 1, "page_end": 1},
    {"ordinal": 1, "kind": "text", "content": "Reviewed synthetic paragraph two.", "page_start": 1, "page_end": 1}]');
update ids set h = public.admin_material_upload(id) -> 'review' ->> 'version_hash' where name = 'u';

select ok((select h from ids where name = 'u') ~ '^[0-9a-f]{64}$', 'the extracted version has a hash');
select is((public.admin_material_upload((select id from ids where name = 'u')) -> 'review' ->> 'segment_count')::int, 2,
  'the review state counts the segments');
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Checked every segment.') $$, '42501',
  'The person who recorded the extraction cannot review it', 'whoever recorded the extraction cannot review it');
select set_config('request.jwt.claims', '{"sub": "e6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Checked every segment.') $$, '42501', null,
  'a rights manager without uploads.review cannot review');

-- Uploader and owner do not count ---------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "e2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Checked every segment.') $$, '42501',
  'The uploader cannot review their own upload', 'the uploader cannot review their own upload');
select set_config('request.jwt.claims', '{"sub": "e9999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Checked every segment.') $$, '42501',
  'The project owner is not one of the independent reviewers', 'the owner is not one of the two reviewers');

-- First reviewer -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "e7777777-7777-4777-8777-777777777777", "role": "authenticated"}', true);
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  repeat('0', 64), 'approve', 'Checked every segment.') $$, '22023', null,
  'an approval must name the current version hash');
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'ok') $$, '22023', null,
  'a reviewer says what they checked');
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'request_changes', 'Checked every segment.') $$, '22023', null,
  'only approve or reject');
select is(public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Compared both segments with the stored file.'),
  '{"status": "in_review", "approvals": 1}'::jsonb, 'one approval puts the upload in review');
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Approving again to reach two.') $$, '42501', null,
  'one decision per person');
select is((select count(*) from public.segments_for_use('display', 10000) where source_code = 'pf4c-src')::int, 0,
  'segments are not usable with one approval');

-- An approval stops counting when the reviewer loses the permission.
reset role;
delete from public.user_roles where user_id = 'e7777777-7777-4777-8777-777777777777';
select is(private.counting_approvals((select id from ids where name = 'u')), 0,
  'a reviewer who lost uploads.review no longer counts');
insert into public.user_roles (user_id, role) values ('e7777777-7777-4777-8777-777777777777', 'reviewer');
select is(private.counting_approvals((select id from ids where name = 'u')), 1, 'and counts again when restored');
select throws_ok($$ update public.source_segments set chapter_id = (select id from public.chapters order by id limit 1),
  mapping = 'confirmed' where document_id = (select document_id from public.material_uploads
  where id = (select id from ids where name = 'u')) and ordinal = 0 $$, '42501', null,
  'the chapter mapping is fixed once review starts');
select set_config('request.jwt.claims', '', true);
select throws_ok($$ insert into public.material_upload_reviews (upload_id, version_hash, decision, notes, reviewer)
  values ((select id from ids where name = 'u'), (select h from ids where name = 'u'), 'approve',
          'Fabricated approval by a server job.', 'e6666666-6666-4666-8666-666666666666') $$, '42501', null,
  'no writer can insert a decision without a signed-in reviewer');
select throws_ok($$ insert into public.material_uploads
  (storage_path, sha256, size_bytes, mime_type, original_filename, claimed_source, intake_status)
  values (repeat('1', 64) || '/00000000-0000-4000-8000-000000000031', repeat('1', 64), 10, 'text/plain',
          'x.txt', 'x', 'reviewed') $$, '42501', null,
  'an upload cannot be created as reviewed');
set local role authenticated;

-- "reviewed" is refused without two approvals, for every writer ----------------------
reset role;
select throws_ok($$ update public.material_uploads set intake_status = 'reviewed'
  where id = (select id from ids where name = 'u') $$, '42501', null,
  'even the service role cannot mark an upload reviewed with one approval');
select throws_ok($$ update public.material_upload_reviews set decision = 'reject'
  where upload_id = (select id from ids where name = 'u') $$, '42501', null,
  'review decisions are append-only');
select throws_ok($$ delete from public.material_upload_reviews where upload_id = (select id from ids where name = 'u') $$,
  '42501', null, 'review decisions cannot be deleted');
set local role authenticated;
select throws_ok($$ select * from public.material_upload_reviews $$, '42501', null,
  'the reviews table is closed to clients');

-- Second reviewer ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "e8888888-8888-4888-8888-888888888888", "role": "authenticated"}', true);
select is(public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Read both segments against the stored file.'),
  '{"status": "reviewed", "approvals": 2}'::jsonb, 'a second independent approval marks the upload reviewed');
select is(public.admin_material_upload((select id from ids where name = 'u')) ->> 'intake_status', 'reviewed',
  'the upload is reviewed');
select is(jsonb_array_length(public.admin_material_upload((select id from ids where name = 'u')) -> 'review' -> 'decisions'), 2,
  'both decisions are shown');
select is((select count(*) from public.segments_for_use('display', 10000) where source_code = 'pf4c-src')::int, 2,
  'reviewed segments are available for the uses their licence permits');
select is((select count(*) from public.segments_for_use('derive_questions', 10000) where source_code = 'pf4c-src')::int, 0,
  'and only those: the licence does not permit deriving questions');
select throws_ok($$ select public.review_material_upload((select id from ids where name = 'u'),
  (select h from ids where name = 'u'), 'approve', 'Checked every segment again.') $$, '22023', null,
  'a reviewed upload takes no more decisions');

-- Rejection, audit, Knowledge Layer --------------------------------------------------------
reset role;
select ok((select count(*) from public.audit_log where entity = 'material_upload_reviews') >= 2,
  'review decisions are audited');
update public.material_uploads set intake_status = 'rejected', status_reason = 'synthetic rejection after review'
  where id = (select id from ids where name = 'u');
select is((select count(*) from public.segments_for_use('display', 10000) where source_code = 'pf4c-src')::int, 0,
  'rejecting a reviewed upload makes its segments unusable again');
select is((select count(*) from public.knowledge_entries), (select n from kl_before),
  'review never writes to the Knowledge Layer');

select * from finish();
rollback;
