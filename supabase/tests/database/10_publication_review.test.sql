-- Publication needs an independent review; only rights managers change
-- rights; copy checks cover explanations, options and unrelated segments.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('d1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'author@example.test', '{}', now(), now()),
  ('d2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'reviewer@example.test', '{}', now(), now()),
  ('d3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'rights@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('d1111111-1111-4111-8111-111111111111', 'content_admin'),
  ('d2222222-2222-4222-8222-222222222222', 'content_admin'),
  ('d3333333-3333-4333-8333-333333333333', 'rights_manager');

-- Sources: an open one that permits deriving, a restricted one.
insert into public.sources (code, kind, title, publisher, tier) values
  ('p-open', 'textbook', 'Open book', 'Open Press', 'open'),
  ('p-restricted', 'textbook', 'Restricted book', 'Big Publisher', 'restricted');
insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor, permitted_uses, decided_on) values
  ('p-l-open', (select id from public.sources where code = 'p-open'), 'open_licence', 'active', 'CC BY 4.0',
   'https://creativecommons.org/licenses/by/4.0/', 'Open Press', '{store,display,derive_questions}', current_date),
  ('p-l-restricted', (select id from public.sources where code = 'p-restricted'), 'open_licence', 'active', 'Reference copy',
   'https://example.org/terms', 'Big Publisher', '{store,model_evaluation}', current_date);
insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes) values
  ((select id from public.sources where code = 'p-open'), 'store/p-open.pdf', repeat('5', 64), 'application/pdf', 10),
  ((select id from public.sources where code = 'p-restricted'), 'store/p-restricted.pdf', repeat('6', 64), 'application/pdf', 10);
insert into public.source_segments (document_id, ordinal, kind, content, content_hash, page_start) values
  ((select id from public.source_documents where sha256 = repeat('5', 64)), 0, 'text', 'Open text about levers and pulleys.', repeat('7', 64), 1),
  ((select id from public.source_documents where sha256 = repeat('6', 64)), 0, 'solution',
   'Resolving forces along the incline gives a equals g sin theta, which is five metres per second squared.', repeat('8', 64), 1);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "d1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
insert into public.questions (code, type, stem, origin, content_hash)
values ('p-q1', 'integer', 'An original stem about a trolley.', 'owner_authored', repeat('9', 64));

select throws_ok($$ update public.questions set rights_status = 'cleared' where code = 'p-q1' $$,
  '42501', null, 'a content admin cannot clear rights');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, derived_from_segment_id)
     values ('p-q2', 'integer', 'Resolving forces along the incline gives a equals g sin theta, which is five metres per second squared.',
             'owner_authored', repeat('a', 64), (select id from public.source_segments where content_hash = repeat('7', 64))) $$,
  '42501', null, 'naming an unrelated permitted segment does not license copied restricted text');
select throws_ok(
  $$ insert into public.explanations (question_id, body)
     values ((select id from public.questions where code = 'p-q1'),
             'Resolving forces along the incline gives a equals g sin theta, which is five metres per second squared.') $$,
  '42501', null, 'an explanation cannot copy restricted text');
select throws_ok(
  $$ insert into public.question_options (question_id, label, body, sort_order)
     values ((select id from public.questions where code = 'p-q1'), 'A',
             'Resolving forces along the incline gives a equals g sin theta, which is five metres per second squared.', 1) $$,
  '42501', null, 'an option cannot copy restricted text');

select set_config('request.jwt.claims', '{"sub": "d3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
reset role;
-- (rights managers act through their own policies; here the update runs as the rights manager's identity)
update public.questions set rights_status = 'cleared' where code = 'p-q1';
select is((select rights_status::text from public.questions where code = 'p-q1'), 'cleared', 'a rights manager clears rights');
set local role authenticated;

select set_config('request.jwt.claims', '{"sub": "d1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ update public.questions set workflow_state = 'published' where code = 'p-q1' $$,
  '42501', null, 'the author cannot publish without a review');
select lives_ok(
  $$ insert into public.question_reviews (question_id, decision) values ((select id from public.questions where code = 'p-q1'), 'approve') $$,
  'the author can record a review');
select throws_ok($$ update public.questions set workflow_state = 'published' where code = 'p-q1' $$,
  '42501', null, 'the author''s own approval does not count');

select set_config('request.jwt.claims', '{"sub": "d2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
insert into public.question_reviews (question_id, decision) values ((select id from public.questions where code = 'p-q1'), 'approve');
select lives_ok($$ update public.questions set workflow_state = 'published' where code = 'p-q1' $$,
  'an independent approval allows publishing');
select throws_ok(
  $$ insert into public.question_reviews (question_id, reviewer, decision)
     values ((select id from public.questions where code = 'p-q1'), 'd1111111-1111-4111-8111-111111111111', 'approve') $$,
  '42501', null, 'nobody records a review in someone else''s name');

select * from finish();
rollback;
