-- Knowledge Layer (P1-M1): seed integrity, track separation, review rules and RLS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- ---------------------------------------------------------------- seed
select ok((select count(*) from public.knowledge_entries) > 0, 'the knowledge seed loaded');
select is(
  (select count(*) from public.knowledge_entries
    where author like 'agent:%' and status not in ('draft', 'agent_prechecked')),
  0::bigint,
  'no agent-drafted entry is marked as human reviewed');
select is(
  (select count(*) from public.knowledge_entries where 'display' = any (effective_uses)),
  0::bigint,
  'nothing is displayable while the engineering-knowledge licence is a draft');
select is(
  (select count(*) from public.knowledge_track_map m join public.exam_tracks t on t.id = m.track_id
    where t.code = 'JEE_ADV'),
  0::bigint,
  'nothing is mapped to JEE Advanced (no syllabus map yet)');
select is(
  (select count(*) from public.knowledge_track_map m
     join public.exam_tracks t on t.id = m.track_id
     join public.chapters c on c.id = m.chapter_id
    where (t.code = 'CBSE' and c.code not like 'cbse-%')
       or (t.code = 'JEE_MAIN' and c.code not like 'jm-%')
       or (t.code = 'NEET_UG' and c.code not like 'neet-%')),
  0::bigint,
  'every mapped chapter belongs to its own track');

-- ---------------------------------------------------------------- constraints
select throws_ok(
  $$ insert into public.knowledge_track_map (entry_id, track_id, chapter_id)
     select 'phy.proj.range', t.id, c.id from public.exam_tracks t, public.chapters c
     where t.code = 'NEET_UG' and c.code = 'cbse-phy-11-c03' $$,
  '23514', null, 'a chapter cannot be mapped for a track whose syllabus lacks it');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, permitted_uses, effective_uses, knowledge_version)
     values ('t12.reviewed', 'formula', 1, 'reviewed', 'owner_authored', 'owner', 'eie-engineering-knowledge', '{}', '{}', '{}', '0123456789abcdef') $$,
  '23514', null, 'reviewed needs review records');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, permitted_uses, effective_uses, reviews, knowledge_version)
     values ('t12.rejects', 'formula', 1, 'approved', 'owner_authored', 'owner', 'eie-engineering-knowledge', '{}', '{}', '{}',
       '[{"reviewer": "reviewer:a1", "outcome": "reject"}, {"reviewer": "reviewer:b2", "outcome": "reject"}]', '0123456789abcdef') $$,
  '23514', null, 'approved needs two accepting reviewers, not any two reviews');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, permitted_uses, effective_uses, knowledge_version)
     values ('t12.wider', 'formula', 1, 'draft', 'owner_authored', 'owner', 'eie-engineering-knowledge', '{}', '{store}', '{store,display}', '0123456789abcdef') $$,
  '23514', null, 'effective uses cannot exceed permitted uses');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, permitted_uses, effective_uses, knowledge_version)
     values ('t12.agent', 'formula', 1, 'draft', 'eie_engineering', 'agent:claude', 'eie-engineering-knowledge', '{}', '{display}', '{display}', '0123456789abcdef') $$,
  '23514', null, 'an unreviewed agent-drafted entry cannot be displayable');

select ok(
  (select prosrc from pg_proc where proname = 'guard_knowledge_track_map') like '%sv.status in (''draft'', ''confirmed'')%',
  'the track-map guard ignores superseded and retired syllabus versions');

-- An approved, displayable entry (owner-authored, two reviews) for the RLS checks below.
insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, permitted_uses, effective_uses, reviews, knowledge_version)
values ('t12.approved', 'fact_card', 1, 'approved', 'owner_authored', 'owner:darwin', 'eie-engineering-knowledge', '{"statement": "test"}',
  '{store,display}', '{store,display}',
  '[{"reviewer": "reviewer:a1", "outcome": "accept", "date": "2026-12-03"}, {"reviewer": "reviewer:b2", "outcome": "accept", "date": "2026-12-03"}]',
  '0123456789abcdef');

-- ---------------------------------------------------------------- question concepts
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('c1211111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 't12-student@example.test', '{}', now(), now()),
  ('c1222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 't12-admin@example.test', '{}', now(), now()),
  ('c1233333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 't12-reviewer@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('c1222222-2222-4222-8222-222222222222', 'content_admin'),
  ('c1233333-3333-4333-8333-333333333333', 'reviewer');

select throws_ok(
  $$ insert into public.question_concepts (question_id, concept_id, role, assigned_by, status, confirmed_by)
     select id, 'phy.projectile', 'tests', 'engine', 'confirmed', 'c1222222-2222-4222-8222-222222222222'
     from public.questions limit 1 $$,
  '23514', null, 'the engine can only suggest a concept');

-- ---------------------------------------------------------------- RLS
set local role anon;
select is((select count(*) from public.knowledge_entries), 1::bigint,
  'anon sees only the approved displayable entry');
select is((select count(*) from public.concept_edges), 0::bigint, 'anon sees no draft edges');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c1211111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select is((select count(*) from public.knowledge_entries where status = 'draft'), 0::bigint,
  'a student sees no draft entries');
select is((select count(*) from public.knowledge_track_map), 0::bigint,
  'a student sees no track maps of draft entries');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, knowledge_version)
     values ('t12.student', 'formula', 1, 'draft', 'owner_authored', 'owner', 'eie-engineering-knowledge', '{}', '0123456789abcdef') $$,
  '42501', null, 'a student cannot write knowledge entries');
select throws_ok(
  $$ insert into public.question_concepts (question_id, concept_id, role, assigned_by)
     select id, 'phy.projectile', 'tests', 'author' from public.questions limit 1 $$,
  '42501', null, 'a student cannot map questions to concepts');

select set_config('request.jwt.claims', '{"sub": "c1233333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
select ok((select count(*) from public.knowledge_entries where status = 'draft') > 0,
  'a reviewer sees draft entries');

select set_config('request.jwt.claims', '{"sub": "c1222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select lives_ok(
  $$ insert into public.question_concepts (question_id, concept_id, role, assigned_by)
     select id, 'phy.projectile', 'tests', 'engine' from public.questions limit 1 $$,
  'a content admin can record an engine suggestion');
select throws_ok(
  $$ update public.question_concepts set assigned_by = 'author', status = 'confirmed'
     where concept_id = 'phy.projectile' $$,
  '23514', null, 'an engine suggestion cannot be relabelled as an author mapping');
select lives_ok(
  $$ insert into public.question_concepts (question_id, concept_id, role, assigned_by, status, confirmed_by)
     select id, 'phy.projectile', 'uses', 'reviewer', 'confirmed', 'c1211111-1111-4111-8111-111111111111'
     from public.questions limit 1 $$,
  'a content admin can confirm a mapping');
select is(
  (select confirmed_by from public.question_concepts where concept_id = 'phy.projectile' and role = 'uses'),
  'c1222222-2222-4222-8222-222222222222'::uuid,
  'confirmed_by is the person confirming, whatever the client sends');
select lives_ok(
  $$ update public.question_concepts set status = 'rejected'
     where concept_id = 'phy.projectile' and role = 'tests' $$,
  'staff can reject an engine suggestion');
select throws_ok(
  $$ insert into public.knowledge_entries (id, store, version, status, origin, author, source_code, payload, knowledge_version)
     values ('t12.admin', 'formula', 1, 'draft', 'owner_authored', 'owner', 'eie-engineering-knowledge', '{}', '0123456789abcdef') $$,
  '42501', null, 'entries are written only by the seed or the service role, not by staff');

select * from finish();
rollback;
