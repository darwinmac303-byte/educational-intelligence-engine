-- PF-4, second slice: the rights step, recorded extraction runs, exact
-- duplicates, fixed segments, and that uploaded segments stay unusable
-- until review. Nothing reaches the Knowledge Layer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('d2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'pf4b.contributor@example.test', now(), '{}', now(), now()),
  ('d3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'pf4b.content@example.test', now(), '{}', now(), now()),
  ('d6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated',
   'pf4b.rights@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('d2222222-2222-4222-8222-222222222222', 'contributor'),
  ('d3333333-3333-4333-8333-333333333333', 'content_admin'),
  ('d6666666-6666-4666-8666-666666666666', 'rights_manager');

-- Two synthetic sources: one whose licence permits storing, one with none.
insert into public.sources (code, kind, title, publisher, tier) values
  ('pf4-licensed', 'textbook', 'Synthetic licensed notes', 'Synthetic Press', 'open'),
  ('pf4-norights', 'textbook', 'Synthetic unlicensed notes', 'Synthetic Press', 'restricted'),
  ('pf4-synthtier', 'textbook', 'Synthetic-tier source', 'Synthetic Press', 'synthetic');
insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor,
                             permitted_uses, decided_on) values
  ('pf4-l', (select id from public.sources where code = 'pf4-licensed'), 'open_licence', 'active',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Synthetic Press',
   '{store,display,derive_questions}', current_date);
-- An existing stored document of the licensed source, for duplicate checks.
insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes)
values ((select id from public.sources where code = 'pf4-licensed'), 'content/x.txt', repeat('9', 64), 'text/plain', 10);
insert into public.source_segments (document_id, ordinal, kind, content, content_hash)
values ((select id from public.source_documents where sha256 = repeat('9', 64)), 0, 'text', 'Shared paragraph',
        encode(sha256(convert_to('Shared paragraph', 'UTF8')), 'hex'));

insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('intake', repeat('c', 64) || '/00000000-0000-4000-8000-000000000011',
        'd2222222-2222-4222-8222-222222222222', '{"size": 200}');
create temp table kl_before on commit drop as select count(*) as n from public.knowledge_entries;
create temp table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'licensed', id from public.sources where code = 'pf4-licensed';
insert into ids select 'norights', id from public.sources where code = 'pf4-norights';
insert into ids select 'synthtier', id from public.sources where code = 'pf4-synthtier';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "d2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
insert into ids select 'u', public.register_material_upload(
  repeat('c', 64) || '/00000000-0000-4000-8000-000000000011', repeat('c', 64), 200,
  'text/plain', 'notes.txt', 'owner_supplied_pending', 'Synthetic source');

-- Rights before classification -------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "d6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'licensed')) $$, '22023', null,
  'rights cannot be recorded before the upload is classified');

select set_config('request.jwt.claims',
  '{"sub": "d3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select lives_ok($$ select public.classify_material_upload((select id from ids where name = 'u'),
  'owner_supplied_pending', 'iit_foundation', 'notes', '{}', array['8'], '{}', null, null, null) $$,
  'a content admin classifies the upload');
select throws_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'licensed')) $$, '42501', null,
  'a content admin cannot record rights');
select throws_ok($$ select public.admin_intake_sources() $$, '42501', null,
  'only rights managers list sources for the rights step');

-- Rights manager -----------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "d6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select is((select (e ->> 'permits_store')::boolean from jsonb_array_elements(public.admin_intake_sources()) e
           where e ->> 'code' = 'pf4-licensed'), true, 'the licensed source permits storing');
select is((select (e ->> 'permits_store')::boolean from jsonb_array_elements(public.admin_intake_sources()) e
           where e ->> 'code' = 'pf4-norights'), false, 'the unlicensed source does not');
select throws_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'norights')) $$, '42501', null,
  'a source without a licence that permits storing is refused');
select is(public.admin_material_upload((select id from ids where name = 'u')) ->> 'intake_status',
  'awaiting_rights', 'and the upload stays awaiting rights');
select is((select (e ->> 'permits_store')::boolean from jsonb_array_elements(public.admin_intake_sources()) e
           where e ->> 'code' = 'pf4-synthtier'), false, 'a synthetic-tier source without a licence is not offered');
select throws_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'synthtier')) $$, '42501', null,
  'a synthetic-tier source does not stand in for a licence');
select lives_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'licensed')) $$, 'a licensed source is recorded');
select is(public.admin_material_upload((select id from ids where name = 'u')) ->> 'intake_status',
  'rights_recorded', 'the upload moves to rights recorded');
select is(public.admin_material_upload((select id from ids where name = 'u')) -> 'source' ->> 'code',
  'pf4-licensed', 'the source is shown with the upload');
select throws_ok($$ select public.record_material_rights((select id from ids where name = 'u'),
  (select id from ids where name = 'licensed')) $$, '22023', null,
  'rights are recorded once');

-- Extraction ---------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "d2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select throws_ok($$ select public.record_material_extraction((select id from ids where name = 'u'),
  'needs_ocr', '{"name": "t"}', 1, array[1], '[]') $$, '42501', null,
  'a contributor cannot record an extraction');

select set_config('request.jwt.claims',
  '{"sub": "d6666666-6666-4666-8666-666666666666", "role": "authenticated"}', true);
select throws_ok($$ select public.record_material_extraction((select id from ids where name = 'u'),
  'needs_ocr', '{"name": "t"}', 1, array[1], '[]') $$, '42501', 'Only a content admin can record an extraction',
  'a rights manager records rights but not extractions');

select set_config('request.jwt.claims',
  '{"sub": "d3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select is(public.record_material_extraction((select id from ids where name = 'u'),
  'needs_ocr', '{"name": "t", "version": "1"}', 1, array[1], '[]') ->> 'run', '1',
  'a run that needs OCR is recorded');
select is(public.admin_material_upload((select id from ids where name = 'u')) ->> 'intake_status',
  'rights_recorded', 'and the upload is not extracted');
select throws_ok($$ select public.record_material_extraction((select id from ids where name = 'u'),
  'extracted', '{"name": "t"}', 1, '{}', '[]') $$, '22023', null,
  'an extracted run needs segments');
select throws_ok($$ select public.record_material_extraction((select id from ids where name = 'u'),
  'extracted', '{"name": "t"}', 1, '{}',
  '[{"ordinal": 0, "kind": "poem", "content": "x", "page_start": 1, "page_end": 1}]') $$,
  '22023', 'The extraction record is not valid', 'an unknown segment kind is refused');
select is(public.record_material_extraction((select id from ids where name = 'u'),
  'extracted', '{"name": "t", "version": "1"}', 1, '{}',
  '[{"ordinal": 0, "kind": "chapter_heading", "content": "Chapter 1", "page_start": 1, "page_end": 1, "content_hash": "0000"},
    {"ordinal": 1, "kind": "text", "content": "Shared paragraph", "page_start": 1, "page_end": 1}]'),
  '{"run": 2, "segments": 2, "exact_duplicates": 1}'::jsonb,
  'an extracted run stores the segments and counts exact duplicates');
select is(public.admin_material_upload((select id from ids where name = 'u')) ->> 'intake_status',
  'extracted', 'the upload is extracted');
select is(jsonb_array_length(public.admin_material_upload((select id from ids where name = 'u')) -> 'runs'), 2,
  'both runs are kept');
select is((public.admin_material_segments((select id from ids where name = 'u')) -> 0 ->> 'content_hash'),
  encode(sha256(convert_to('Chapter 1', 'UTF8')), 'hex'),
  'segment hashes are computed by the database, not taken from the caller');
select is(jsonb_array_length(public.admin_material_segments((select id from ids where name = 'u')) -> 1 -> 'duplicates'), 1,
  'the duplicate in another document is listed');
select throws_ok($$ select public.record_material_extraction((select id from ids where name = 'u'),
  'extracted', '{"name": "t"}', 1, '{}',
  '[{"ordinal": 0, "kind": "text", "content": "again", "page_start": 1, "page_end": 1}]') $$,
  '22023', null, 'a document is extracted once');

-- Segments are fixed ----------------------------------------------------------------
insert into ids select 'doc', (public.admin_material_upload((select id from ids where name = 'u')) ->> 'document_id')::uuid;
select throws_ok($$ update public.source_segments set content = 'edited'
  where document_id = (select id from ids where name = 'doc') and ordinal = 1 $$, '42501', null,
  'the text of an uploaded segment cannot be edited');
select throws_ok($$ update public.source_segments set metadata = '{"answer": "B"}'
  where document_id = (select id from ids where name = 'doc') and ordinal = 1 $$, '42501', null,
  'extracted details (metadata) of an uploaded segment cannot be edited');
select throws_ok($$ update public.source_segments set chapter_label = 'Other chapter'
  where document_id = (select id from ids where name = 'doc') and ordinal = 1 $$, '42501', null,
  'the chapter label of an uploaded segment cannot be edited');
select throws_ok($$ delete from public.source_segments where document_id = (select id from ids where name = 'doc') $$,
  '42501', null, 'uploaded segments cannot be deleted');
select throws_ok($$ insert into public.source_segments (document_id, ordinal, kind, content, content_hash)
  values ((select id from ids where name = 'doc'), 9, 'text', 'extra', repeat('1', 64)) $$, '42501', null,
  'no segment can be added after extraction');
select is((select count(*) from public.segments_for_use('display', 10000)
           where content_hash = encode(sha256(convert_to('Chapter 1', 'UTF8')), 'hex'))::int, 0,
  'unreviewed uploaded segments are not available for use');
select is((select count(*) from public.segments_for_use('display', 10000)
           where source_code = 'pf4-licensed')::int, 1,
  'the other stored document of the same source still is');

-- Fixed links, append-only runs, audit, Knowledge Layer -----------------------------
reset role;
select throws_ok($$ update public.material_uploads set source_id = (select id from ids where name = 'norights')
  where id = (select id from ids where name = 'u') $$, '42501', null,
  'the source of an upload cannot change once recorded');
select throws_ok($$ update public.material_extraction_runs set segment_count = 0
  where upload_id = (select id from ids where name = 'u') $$, '42501', null,
  'extraction runs are append-only');
select throws_ok($$ update public.questions set derived_from_segment_id = (
    select id from public.source_segments where document_id = (select id from ids where name = 'doc') and ordinal = 1)
  where id = (select id from public.questions order by code limit 1) $$, '42501', null,
  'a question cannot be derived from an unreviewed uploaded segment');
update public.material_uploads set intake_status = 'rejected', status_reason = 'synthetic rejection'
  where id = (select id from ids where name = 'u');
select is((select count(*) from public.segments_for_use('display', 10000)
           where content_hash = encode(sha256(convert_to('Chapter 1', 'UTF8')), 'hex'))::int, 0,
  'segments of a rejected upload stay unusable');
select ok((select count(*) from public.audit_log where entity = 'material_extraction_runs'
           and entity_id = (select r.id::text from public.material_extraction_runs r
                            where r.upload_id = (select id from ids where name = 'u') and r.run_number = 2)) = 1,
  'extraction runs are audited');
select is((select count(*) from public.knowledge_entries), (select n from kl_before),
  'nothing in the rights or extraction steps writes to the Knowledge Layer');

select * from finish();
rollback;
