-- Knowledge sources: tiers, licences and the gates that keep content without
-- rights out of the question bank, retrieval and training.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- Fixtures: one source per tier situation. All synthetic.
insert into public.sources (code, kind, title, publisher, tier) values
  ('t-open', 'textbook', 'Open book', 'Open Press', 'open'),
  ('t-restricted', 'textbook', 'Restricted book', 'Big Publisher', 'restricted'),
  ('t-nolicence', 'textbook', 'Unlicensed book', 'Big Publisher', 'licensed'),
  ('t-licensed', 'publisher', 'Licensed module', 'Partner Publisher', 'licensed'),
  ('t-synthetic', 'owner', 'Synthetic fixture', 'EIE', 'synthetic');

insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor,
                             permitted_uses, decided_on, attribution, ai_decision_ref) values
  ('l-open', (select id from public.sources where code = 't-open'), 'open_licence', 'active',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press',
   '{store,display,derive_questions,ai_retrieval,model_evaluation}', current_date, 'Open book, Open Press, CC BY 4.0', null),
  -- A licence that tries to grant more than the restricted tier allows.
  ('l-restricted', (select id from public.sources where code = 't-restricted'), 'open_licence', 'active',
   'CC BY-NC-SA 4.0', 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'Big Publisher',
   '{store,display,ai_retrieval,ai_training,third_party_ai_processing,model_evaluation}', current_date, null,
   'test decision (the tier ceiling must still refuse)');
insert into public.licences (code, source_id, basis, status, licence_name, licensor, permitted_uses,
                             decided_on, starts_on, expires_on, evidence_path, evidence_sha256) values
  ('l-partner', (select id from public.sources where code = 't-licensed'), 'publisher_agreement', 'active',
   'Content licence 2027', 'Partner Publisher', '{store,display,derive_questions}',
   current_date, current_date - 10, current_date + 30, 'agreements/partner.pdf', repeat('e', 64));

-- Tier ceilings -----------------------------------------------------------------------
select ok(public.source_permits((select id from public.sources where code = 't-open'), 'display'),
  'an open source with an active licence can be shown');
select ok(not public.source_permits((select id from public.sources where code = 't-open'), 'ai_training'),
  'an open licence that does not list training does not permit it');
select ok(public.source_permits((select id from public.sources where code = 't-restricted'), 'store'),
  'restricted content can be stored');
select ok(public.source_permits((select id from public.sources where code = 't-restricted'), 'model_evaluation'),
  'restricted content can be used in offline evaluation');
select ok(not public.source_permits((select id from public.sources where code = 't-restricted'), 'display'),
  'restricted content cannot be shown even if a licence row lists display');
select ok(not public.source_permits((select id from public.sources where code = 't-restricted'), 'ai_training'),
  'restricted content cannot be used for training even if a licence row lists it');
select ok(not public.source_permits((select id from public.sources where code = 't-restricted'), 'ai_retrieval'),
  'restricted content cannot enter retrieval');
select ok(not public.source_permits((select id from public.sources where code = 't-nolicence'), 'store'),
  'a source with no licence permits nothing, not even storage');
select ok(public.source_permits((select id from public.sources where code = 't-licensed'), 'derive_questions'),
  'a licensed source permits what its agreement lists');
select ok(not public.source_permits((select id from public.sources where code = 't-licensed'), 'display', current_date + 31),
  'an agreement stops permitting anything after it expires');
select ok(not public.source_permits((select id from public.sources where code = 't-synthetic'), 'ai_training'),
  'synthetic fixtures are never training data');
select ok(not public.source_permits((select id from public.sources where code = 'cbse27-physics'), 'store'),
  'an official syllabus permits nothing until a rights decision is recorded');
select is((select tier::text from public.sources where code = 'cbse27-physics'), 'official_public',
  'existing official sources were placed in the official_public tier');

-- Licence integrity -------------------------------------------------------------------
select throws_ok(
  $$ insert into public.licences (code, source_id, basis, licence_name, licensor)
     values ('l-bad', (select id from public.sources where code = 't-licensed'), 'publisher_agreement', 'x', 'y') $$,
  '23514', null, 'a publisher agreement needs its evidence file and hash');
select throws_ok(
  $$ update public.licences set permitted_uses = '{store,ai_training}' where code = 'l-open' $$,
  '23514', null, 'an active licence''s terms cannot be changed');
select lives_ok(
  $$ update public.licences set status = 'withdrawn' where code = 'l-partner' $$,
  'a licence can be withdrawn');
select throws_ok(
  $$ update public.licences set status = 'active' where code = 'l-partner' $$,
  '23514', null, 'a withdrawn licence cannot be reactivated');
select ok(not public.source_permits((select id from public.sources where code = 't-licensed'), 'display'),
  'a withdrawn licence permits nothing');
select throws_ok(
  $$ insert into public.licences (code, source_id, basis, status, licence_name, licensor, permitted_uses, licence_url)
     values ('l-ref', (select id from public.sources where code = 't-nolicence'), 'open_licence', 'refused', 'x', 'y', '{store}', 'https://example.org') $$,
  '23514', null, 'a refused licence cannot grant anything');

-- Documents and segments --------------------------------------------------------------
select throws_ok(
  $$ insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes)
     values ((select id from public.sources where code = 't-nolicence'), 'store/x.pdf', repeat('1', 64), 'application/pdf', 10) $$,
  '42501', null, 'a document from an unlicensed source cannot be stored');
select lives_ok(
  $$ insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes)
     values ((select id from public.sources where code = 't-open'), 'store/open.pdf', repeat('2', 64), 'application/pdf', 10),
            ((select id from public.sources where code = 't-restricted'), 'store/restricted.pdf', repeat('3', 64), 'application/pdf', 10) $$,
  'documents from sources that permit storage are stored');
select throws_ok(
  $$ insert into public.source_documents (source_id, storage_path, sha256, mime_type, size_bytes)
     values ((select id from public.sources where code = 't-open'), 'https://example.org/x.pdf', repeat('4', 64), 'application/pdf', 10) $$,
  '23514', null, 'a document path is a private-store path, never a public URL');
insert into public.source_segments (document_id, ordinal, kind, content, content_hash, page_start)
select d.id, 0, 'question', 'Segment from ' || d.storage_path, md5(d.storage_path) || md5(d.storage_path), 1
from public.source_documents d where d.sha256 in (repeat('2', 64), repeat('3', 64));

select is((select count(*)::int from public.segments_for_use('ai_retrieval', 1000, false) where source_code like 't-%'), 1,
  'self-hosted retrieval sees only the open segment');
select is((select source_code from public.segments_for_use('ai_retrieval', 1000, false) where source_code like 't-%'), 't-open',
  'the retrievable segment is from the open source');
select is((select attribution from public.segments_for_use('ai_retrieval', 1000, false) where source_code = 't-open'),
  'Open book, Open Press, CC BY 4.0', 'retrieval rows carry the attribution the licence requires');
select is_empty($$ select 1 from public.segments_for_use('ai_training') where source_code like 't-%' $$,
  'no segment is exportable for training');
select is((select count(*)::int from public.segments_for_use('model_evaluation', 1000, false) where source_code like 't-%'), 2,
  'both segments are usable for self-hosted evaluation');
select is_empty($$ select 1 from public.segments_for_use('store') $$,
  'segments_for_use never serves the store purpose');

-- AI uses are separate: hosted models need third_party_ai_processing ---------------------
select is_empty($$ select 1 from public.segments_for_use('ai_retrieval') where source_code like 't-%' $$,
  'retrieval through a hosted model needs third_party_ai_processing, which no licence grants yet');
select is_empty($$ select 1 from public.segments_for_use('model_evaluation') where source_code like 't-%' $$,
  'evaluation through a hosted model needs third_party_ai_processing too');
select throws_ok(
  $$ insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor, permitted_uses, decided_on)
     values ('l-ai-implied', (select id from public.sources where code = 't-open'), 'open_licence', 'active',
             'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press', '{third_party_ai_processing}', current_date) $$,
  '23514', null, 'third-party AI processing is never granted without a cited decision');
select throws_ok(
  $$ insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor, permitted_uses, decided_on)
     values ('l-train-implied', (select id from public.sources where code = 't-open'), 'open_licence', 'active',
             'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press', '{ai_training}', current_date) $$,
  '23514', null, 'AI training is never granted without a cited decision');
select lives_ok(
  $$ insert into public.licences (code, source_id, basis, status, licence_name, licence_url, licensor, permitted_uses, decided_on, ai_decision_ref)
     values ('l-ai-decided', (select id from public.sources where code = 't-open'), 'open_licence', 'active',
             'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Open Press', '{third_party_ai_processing}', current_date,
             'test decision') $$,
  'a licence can grant third-party AI processing with a cited decision');
select is((select source_code from public.segments_for_use('ai_retrieval') where source_code like 't-%'), 't-open',
  'once decided, hosted retrieval sees the open segment');
select is_empty($$ select 1 from public.segments_for_use('model_evaluation') where source_code = 't-restricted' $$,
  'restricted content never reaches a hosted evaluation model');

-- Question bank gates -----------------------------------------------------------------
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, derived_from_segment_id)
     values ('d-q1', 'integer', 'x', 'owner_authored', repeat('5', 64),
             (select s.id from public.source_segments s join public.source_documents d on d.id = s.document_id
              where d.sha256 = repeat('3', 64))) $$,
  '42501', null, 'a question cannot be derived from restricted content');
select lives_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, derived_from_segment_id)
     values ('d-q2', 'integer', 'x', 'owner_authored', repeat('6', 64),
             (select s.id from public.source_segments s join public.source_documents d on d.id = s.document_id
              where d.sha256 = repeat('2', 64))) $$,
  'a question can be derived from open content whose licence permits it');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash) values ('d-q3', 'integer', 'x', 'licensed', repeat('7', 64)) $$,
  '23514', null, 'a licensed question must name its source');
select throws_ok(
  $$ insert into public.questions (code, type, stem, origin, content_hash, source_id, rights_status, workflow_state)
     values ('d-q4', 'integer', 'x', 'licensed', repeat('8', 64),
             (select id from public.sources where code = 't-licensed'), 'cleared', 'published') $$,
  '42501', null, 'a question cannot be published once its source no longer permits display');

-- Retirement when rights lapse.
insert into public.licences (code, source_id, basis, status, licence_name, licensor, permitted_uses,
                             decided_on, starts_on, expires_on, evidence_path, evidence_sha256) values
  ('l-partner2', (select id from public.sources where code = 't-licensed'), 'publisher_agreement', 'active',
   'Content licence 2027 (renewal)', 'Partner Publisher', '{store,display}',
   current_date, current_date - 1, current_date + 5, 'agreements/partner2.pdf', repeat('f', 64));
insert into public.questions (code, type, stem, origin, content_hash, source_id, rights_status, workflow_state)
values ('d-q5', 'integer', 'x', 'licensed', repeat('9', 64),
        (select id from public.sources where code = 't-licensed'), 'cleared', 'published');
select is(public.retire_questions_without_rights(current_date), 0, 'nothing is retired while the licence is valid');
select is(public.retire_questions_without_rights(current_date + 6), 1, 'a question is retired when its licence expires');

-- RLS ---------------------------------------------------------------------------------
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('88888888-8888-4888-8888-888888888888', 'authenticated', 'authenticated', 'stu7@example.test', '{}', now(), now());
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "88888888-8888-4888-8888-888888888888", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.source_segments $$, 'students cannot read extracted segments');
select is_empty($$ select 1 from public.licences $$, 'students cannot read licences');

select * from finish();
rollback;
