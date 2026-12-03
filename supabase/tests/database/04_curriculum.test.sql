-- Curriculum: public read, admin-only writes, track separation and integrity.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- Seeded data (supabase/seed/curriculum.sql) -----------------------------------
select results_eq(
  $$ select t.code || ':' || v.status::text from public.syllabus_versions v
     join public.exam_tracks t on t.id = v.track_id where v.is_current order by t.sort_order $$,
  array['CBSE:draft', 'JEE_MAIN:draft', 'NEET_UG:draft'],
  'CBSE, JEE Main and NEET have one current draft version each');
select is_empty(
  $$ select 1 from public.syllabus_versions v join public.exam_tracks t on t.id = v.track_id
     where t.code = 'JEE_ADV' $$,
  'JEE Advanced has no syllabus version (official documents not collected)');
select is(
  (select count(*)::int from public.subjects), 4,
  'subjects are shared: four rows for all tracks');
select is_empty(
  $$ select class_level from public.syllabus_units u join public.syllabus_versions v on v.id = u.version_id
     where v.code = 'cbse-2026-27' and class_level not in ('11', '12') $$,
  'CBSE units are Class 11 or 12 only');
select is_empty(
  $$ select 1 from public.chapter_track_map m
     group by m.chapter_id having count(distinct m.version_id) > 1 $$,
  'no chapter is shared between tracks by the seed (sharing is explicit only)');
select is_empty(
  $$ select 1 from public.sources where kind in ('official_syllabus', 'official_bulletin')
     and (url is null or sha256 is null or retrieved_on is null) $$,
  'every official source has a url, hash and retrieval date');
select ok(
  (select bool_and(cardinality(known_gaps) > 0) from public.syllabus_versions where status = 'draft'),
  'every draft version lists its known gaps');

-- Integrity --------------------------------------------------------------------
select throws_ok(
  $$ insert into public.chapter_track_map (version_id, unit_id, subject_id, chapter_id)
     select u.version_id, u.id, u.subject_id, c.id
     from public.syllabus_units u, public.chapters c
     where u.code = 'jm-phy-u01' and c.code = 'cbse-bio-11-c01' limit 1 $$,
  '23503', null, 'a chapter cannot be mapped under a unit of another subject');
insert into public.topics (chapter_id, code, name)
select id, 'test-unmapped-topic', 'Belongs to unit 2' from public.chapters where code = 'jm-phy-u02-c1';
select throws_ok(
  $$ insert into public.topic_track_map (version_id, chapter_map_id, chapter_id, topic_id)
     select m.version_id, m.id, m.chapter_id, t.id
     from public.chapter_track_map m join public.chapters c on c.id = m.chapter_id,
          public.topics t
     where c.code = 'jm-phy-u01-c1' and t.code = 'test-unmapped-topic' $$,
  '23503', null, 'a topic cannot be mapped under another chapter');
select throws_ok(
  $$ insert into public.sources (code, kind, title, publisher) values
       ('unverified-doc', 'official_syllabus', 'Unknown', 'Unknown') $$,
  '23514', null, 'an official source without url, hash and date is rejected');
select throws_ok(
  $$ insert into public.syllabus_versions (track_id, code, exam_cycle, is_current)
     select id, 'cbse-dup', 'x', true from public.exam_tracks where code = 'CBSE' $$,
  '23505', null, 'a track has at most one current version');

-- Confirmed versions are frozen
insert into public.syllabus_versions (track_id, code, exam_cycle, status, confirmed_on)
select id, 'jee_adv-test', 'JEE (Advanced) test', 'draft', null from public.exam_tracks where code = 'JEE_ADV';
insert into public.syllabus_units (version_id, subject_id, code, name)
select v.id, s.id, 'ja-phy-u01', 'Test unit'
from public.syllabus_versions v, public.subjects s where v.code = 'jee_adv-test' and s.code = 'physics';
update public.syllabus_versions set status = 'confirmed', confirmed_on = date '2026-12-02'
where code = 'jee_adv-test';
select throws_ok(
  $$ update public.syllabus_units set name = 'Changed' where code = 'ja-phy-u01' $$,
  '23514', null, 'units of a confirmed version cannot change');
select throws_ok(
  $$ update public.syllabus_versions set exam_cycle = 'changed' where code = 'jee_adv-test' $$,
  '23514', null, 'a confirmed version''s content cannot change');
select lives_ok(
  $$ update public.syllabus_versions set status = 'superseded' where code = 'jee_adv-test' $$,
  'a confirmed version can be superseded');

-- RLS ----------------------------------------------------------------------------
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('44444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'stu@example.test', '{}', now(), now()),
  ('55555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'admin@example.test', '{}', now(), now());
insert into public.user_roles (user_id, role) values ('55555555-5555-4555-8555-555555555555', 'content_admin');

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select ok((select count(*) from public.topic_track_map) > 0, 'anonymous visitors can read the syllabus');
select is((select count(*)::int from public.syllabus_versions where is_current), 3,
  'anonymous visitors can read syllabus versions');
select throws_ok($$ insert into public.subjects (code, name) values ('hacking', 'Hacking') $$,
  '42501', null, 'anonymous visitors cannot write the curriculum');

reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "44444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select throws_ok($$ insert into public.subjects (code, name) values ('hacking', 'Hacking') $$,
  '42501', null, 'students cannot add subjects');
update public.chapters set name = 'Vandalised' where code = 'jm-phy-u01-c1';
select isnt(
  (select name from public.chapters where code = 'jm-phy-u01-c1'), 'Vandalised',
  'students cannot rename chapters');
select is_empty($$ select 1 from public.syllabus_versions where status = 'retired' $$,
  'students do not see retired versions');

select set_config('request.jwt.claims',
  '{"sub": "55555555-5555-4555-8555-555555555555", "role": "authenticated"}', true);
select lives_ok($$ insert into public.subjects (code, name) values ('economics', 'Economics') $$,
  'content admins can add subjects');
reset role;
select ok(
  exists (select 1 from public.audit_log where entity = 'subjects' and action = 'subjects.insert'
          and actor_id = '55555555-5555-4555-8555-555555555555'),
  'an admin''s curriculum change is audited');
select is(
  (select count(*)::int from public.audit_log where entity in ('topics', 'chapters') and actor_id is null),
  0, 'seed loading is not written to the audit log');

select * from finish();
rollback;
