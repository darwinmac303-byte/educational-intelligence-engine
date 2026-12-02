-- Attempts to get around the content-rights gates (stabilisation review of
-- ADR-026). Each test is an attack that must fail. All data is synthetic.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.sources (code, kind, title, publisher, tier) values
  ('b-open', 'textbook', 'Open book', 'Open Press', 'open'),
  ('b-restricted', 'textbook', 'Restricted book', 'Big Publisher', 'restricted');
insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor,
                             permitted_uses, decided_on) values
  ('b-l-open', (select id from public.sources where code = 'b-open'), 'open_licence', 'active',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press',
   '{store,display,derive_questions,ai_retrieval,external_share,model_evaluation}', current_date),
  ('b-l-restricted', (select id from public.sources where code = 'b-restricted'), 'open_licence', 'active',
   'All rights reserved, reference copy', 'https://example.org/terms', 'Big Publisher',
   '{store,model_evaluation}', current_date);
insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes) values
  ((select id from public.sources where code = 'b-open'), 'store/b-open.pdf', repeat('a', 64), 'application/pdf', 10),
  ((select id from public.sources where code = 'b-restricted'), 'store/b-restricted.pdf', repeat('b', 64), 'application/pdf', 10);
insert into public.source_segments (document_id, ordinal, kind, content, content_hash, page_start)
values ((select id from public.source_documents where sha256 = repeat('b', 64)), 0, 'question',
        'A block of mass 2 kg slides down a frictionless incline of angle 30 degrees. Find its acceleration.',
        repeat('c', 64), 1);

-- 1. Relabelling restricted text as open --------------------------------------------
select throws_ok(
  $$ update public.source_documents set source_id = (select id from public.sources where code = 'b-open')
     where sha256 = repeat('b', 64) $$,
  '42501', null, 'a stored document cannot be moved to a source with wider rights');
select throws_ok(
  $$ update public.source_segments set document_id = (select id from public.source_documents where sha256 = repeat('a', 64))
     where content_hash = repeat('c', 64) $$,
  '42501', null, 'a segment cannot be moved to a document of another source');
select is_empty($$ select 1 from public.segments_for_use('ai_retrieval') where source_code = 'b-restricted' $$,
  'restricted text never reaches retrieval');

-- 2. Rewriting an active licence through draft --------------------------------------
select throws_ok(
  $$ update public.licences set status = 'draft' where code = 'b-l-restricted' $$,
  '23514', null, 'an active licence cannot be sent back to draft to change its terms');

-- 3. Swapping the source of a published question ------------------------------------
insert into public.questions (code, type, stem, origin, content_hash, source_id, rights_status, workflow_state)
values ('b-q1', 'integer', 'An original stem.', 'licensed', repeat('d', 64),
        (select id from public.sources where code = 'b-open'), 'cleared', 'published');
select throws_ok(
  $$ update public.questions set source_id = (select id from public.sources where code = 'b-restricted')
     where code = 'b-q1' $$,
  '42501', null, 'a published question cannot be re-pointed at a source that forbids display');

-- 4. Copying restricted text into a question without naming the segment -------------
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash)
     values ('b-q2', 'numerical',
             'A block of mass 2 kg slides down a frictionless   incline of angle 30 degrees. Find its acceleration.',
             'owner_authored', repeat('e', 64)) $$,
  '42501', null, 'text copied from a stored segment is refused unless the question names that segment');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, derived_from_segment_id)
     values ('b-q3', 'numerical',
             'A block of mass 2 kg slides down a frictionless incline of angle 30 degrees. Find its acceleration.',
             'owner_authored', repeat('f', 64), (select id from public.source_segments where content_hash = repeat('c', 64))) $$,
  '42501', null, 'naming the restricted segment is refused too');
select lives_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash)
     values ('b-q4', 'numerical', 'A trolley of mass 3 kg is pushed with a force of 6 N. Find its acceleration.',
             'owner_authored', repeat('1', 64)) $$,
  'an original question that matches no stored segment is accepted');

-- 5. Retrieval needs permission to send text to a hosted model ------------------------
update public.licences set status = 'withdrawn' where code = 'b-l-open';
insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor,
                             permitted_uses, decided_on) values
  ('b-l-open2', (select id from public.sources where code = 'b-open'), 'open_licence', 'active',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press',
   '{store,ai_retrieval}', current_date);
insert into public.source_segments (document_id, ordinal, kind, content, content_hash, page_start)
values ((select id from public.source_documents where sha256 = repeat('a', 64)), 0, 'text', 'Open text.', repeat('2', 64), 1);
select is_empty($$ select 1 from public.segments_for_use('ai_retrieval') where source_code = 'b-open' $$,
  'retrieval for a hosted model also needs external_share, as the export tool requires');
select isnt_empty($$ select 1 from public.segments_for_use('ai_retrieval', 1000, true) where source_code = 'b-open' $$,
  'self-hosted retrieval needs only ai_retrieval');

select * from finish();
rollback;
