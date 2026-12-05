-- ADR-033 (accepted with the owner's conditions, 2026-12-05): track status,
-- versioned configurations, validation, audit, permissions and no automatic
-- activation.
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('b1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'pf3.synthetic@example.test', now(), '{}', now(), now()),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'pf3.real@school.invalid', now(), '{}', now(), now()),
  ('b3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'pf3.owner@example.test', now(), '{}', now(), now()),
  ('b4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated',
   'pf3.content@example.test', now(), '{}', now(), now());
insert into public.user_roles (user_id, role) values
  ('b3333333-3333-4333-8333-333333333333', 'super_admin'),
  ('b4444444-4444-4444-8444-444444444444', 'content_admin');

-- A confirmed syllabus version for CBSE, only for this test.
insert into public.syllabus_versions (track_id, code, exam_cycle, status, confirmed_on)
select id, 'cbse-test-confirmed', 'test', 'confirmed', current_date
from public.exam_tracks where code = 'CBSE';

create temp table cbse on commit drop as select id from public.exam_tracks where code = 'CBSE';
grant select on cbse to authenticated;

-- Initial state -----------------------------------------------------------------
select results_eq($$ select code, status::text from public.exam_tracks order by sort_order $$,
  $$ values ('CBSE', 'internal'), ('JEE_MAIN', 'internal'), ('JEE_ADV', 'planned'), ('NEET_UG', 'internal') $$,
  'no track is active after the migration; JEE Advanced is planned');
select hasnt_column('public', 'exam_tracks', 'is_active', 'is_active is replaced by status');

-- Visibility --------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b1111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select results_eq($$ select code from public.exam_tracks order by sort_order $$,
  array['CBSE', 'JEE_MAIN', 'NEET_UG'],
  'a synthetic account sees internal tracks, not planned ones');
select lives_ok($$ insert into public.student_track_enrollments (track_id)
  select id from public.exam_tracks where code = 'CBSE' $$,
  'a synthetic account can enrol in an internal track');
select throws_ok($$ select public.admin_exam_configurations('CBSE') $$, '42501', null,
  'students cannot read configurations');
select throws_ok($$ select * from public.exam_configurations $$, '42501', null,
  'the configuration table is closed to clients');

select set_config('request.jwt.claims',
  '{"sub": "b2222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.exam_tracks $$,
  'a real account sees no track while none is active');
select throws_ok($$ insert into public.student_track_enrollments (track_id)
  select id from cbse $$, '42501', null,
  'a real account cannot enrol in an internal track');
select throws_ok($$ select public.start_attempt('CBSE', 'practice') $$, 'P0002', null,
  'a real account cannot start an attempt on an internal track');

-- content_admin: read yes, configure no ---------------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b4444444-4444-4444-8444-444444444444", "role": "authenticated"}', true);
select ok(jsonb_typeof(public.admin_exam_configurations('CBSE') -> 'configurations') = 'array',
  'content_admin (exams.read) can read configurations');
select throws_ok($$ select public.create_exam_configuration_draft('CBSE') $$, '42501', null,
  'content_admin cannot create a configuration');
select throws_ok($$ select public.set_exam_track_status('CBSE', 'retired', 'not allowed here') $$,
  '42501', null, 'content_admin cannot change a track status');

-- super_admin: the configuration lifecycle -----------------------------------
select set_config('request.jwt.claims',
  '{"sub": "b3333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);
create temp table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
reset role;
-- Earlier test runs on the same stack may have left versions (published ones are kept).
delete from public.exam_configurations c using public.exam_tracks t
  where t.id = c.track_id and t.code = 'CBSE' and c.state = 'draft';
create temp table prior on commit drop as
  select coalesce(max(version), 0) as v from public.exam_configurations c
  join public.exam_tracks t on t.id = c.track_id where t.code = 'CBSE';
grant select on prior to authenticated;
set local role authenticated;
insert into ids select 'v1', public.create_exam_configuration_draft('CBSE');
select is(((public.admin_exam_configurations('CBSE') -> 'configurations' -> 0) ->> 'version')::int,
  (select v + 1 from prior), 'a new draft takes the next version number');
select throws_ok($$ select public.create_exam_configuration_draft('CBSE') $$, '23505', null,
  'one draft per track at a time');

-- Validation before save (condition 4) and engine separation (condition 5).
select throws_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), array['7'], '{}', null, '{}', '{}', null) $$,
  '22023', 'Class levels not allowed for this track: 7', 'class 7 is refused for CBSE');
select throws_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), '{}', '{}', null, '{}',
  '{"solver_strategy": "skip_verification"}', null) $$,
  '22023', 'Unknown answer rule: solver_strategy', 'rules outside the closed set are refused');
select throws_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), '{}', '{}', null, '{}',
  '{"numeric_decimal_places": 2.5}', null) $$,
  '22023', null, 'answer rule values are type-checked');
select throws_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), '{}', '{}', null, array['no-such-scheme'], '{}', null) $$,
  '22023', null, 'unknown marking schemes are refused');
select lives_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), array['8', '9', '10', '11', '12'], array['mcq_single']::public.question_type[],
  null, '{}', '{"numeric_decimal_places": 2}', 'test draft') $$,
  'CBSE 8–12 can be configured');
select throws_ok($$ select public.publish_exam_configuration((select id from ids where name = 'v1')) $$,
  '22023', 'Choose a syllabus version', 'publishing needs a syllabus version');
select lives_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), array['11', '12'], array['mcq_single']::public.question_type[],
  'cbse-test-confirmed', '{}', '{}', null) $$, 'a complete draft saves');
select lives_ok($$ select public.publish_exam_configuration((select id from ids where name = 'v1')) $$,
  'a complete draft publishes');

-- Condition 7: publishing does not adopt or activate.
select is((select current_configuration_id from public.exam_tracks where code = 'CBSE'), null,
  'publishing does not put the version into use');
select is((select status::text from public.exam_tracks where code = 'CBSE'), 'internal',
  'publishing does not change the track status');
select throws_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v1'), array['11'], '{}', null, '{}', '{}', null) $$,
  '42501', null, 'a published version cannot be edited');

reset role;
select throws_ok($$ update public.exam_configurations set class_levels = array['12']
  where id = (select id from ids where name = 'v1') $$, '42501', null,
  'a published version is immutable even for the database owner');
set local role authenticated;

select throws_ok($$ select public.set_exam_track_status('CBSE', 'active', 'opening for a test run') $$,
  '42501', null, 'a track cannot open without a configuration in use');
select lives_ok($$ select public.adopt_exam_configuration((select id from ids where name = 'v1')) $$,
  'a published version can be put into use');
select is((select status::text from public.exam_tracks where code = 'CBSE'), 'internal',
  'putting a version into use does not activate the track');
select throws_ok($$ select public.set_exam_track_status('CBSE', 'active', 'short') $$,
  '22023', null, 'a status change needs a reason');
select throws_ok($$ select public.retire_exam_configuration((select id from ids where name = 'v1')) $$,
  '42501', null, 'the version in use cannot be retired');

-- Condition 6: tracks can always be disabled.
select lives_ok($$ select public.set_exam_track_status('NEET_UG', 'planned', 'syllabus not reviewed yet') $$,
  'an unvalidated track can be disabled');
select lives_ok($$ select public.set_exam_track_status('CBSE', 'beta', 'confirmed syllabus in test') $$,
  'beta needs a version in use with a confirmed syllabus, and then works');

-- Putting an unconfirmed version into use cannot keep a beta track open.
reset role;
insert into public.syllabus_versions (track_id, code, exam_cycle, status)
select id, 'cbse-test-draft', 'test', 'draft' from public.exam_tracks where code = 'CBSE';
set local role authenticated;
insert into ids select 'v2', public.create_exam_configuration_draft('CBSE', (select id from ids where name = 'v1'));
select lives_ok($$ select public.update_exam_configuration_draft(
  (select id from ids where name = 'v2'), array['11', '12'], array['mcq_single']::public.question_type[],
  'cbse-test-draft', '{}', '{}', null) $$, 'a second draft points at an unconfirmed syllabus');
select lives_ok($$ select public.publish_exam_configuration((select id from ids where name = 'v2')) $$,
  'and publishes');
select throws_ok($$ select public.adopt_exam_configuration((select id from ids where name = 'v2')) $$,
  '42501', 'The configuration in use needs a syllabus version confirmed by a person',
  'it cannot be put into use while the track is beta');
select lives_ok($$ select public.retire_exam_configuration((select id from ids where name = 'v2')) $$,
  'a version not in use can be retired');

-- The same rules hold for direct writes, even by the service role.
reset role;
set local role service_role;
select throws_ok($$ insert into public.exam_configurations (track_id, version, state, published_at, answer_rules)
  select id, 999, 'published', now(), '{"engine_abstain_threshold": 0.1}' from public.exam_tracks where code = 'JEE_MAIN' $$,
  '42501', 'A configuration starts as a draft', 'a configuration cannot be inserted already published');
select throws_ok($$ insert into public.exam_configurations (track_id, version, answer_rules)
  select id, 999, '{"engine_abstain_threshold": 0.1}' from public.exam_tracks where code = 'JEE_MAIN' $$,
  '22023', 'Unknown answer rule: engine_abstain_threshold', 'engine settings are refused for every writer');
select throws_ok($$ update public.exam_tracks set status = 'active', current_configuration_id = null where code = 'NEET_UG' $$,
  '42501', null, 'a track cannot be opened by a direct write without a confirmed configuration');
reset role;
select throws_ok($$ update public.syllabus_versions set track_id = (select id from public.exam_tracks where code = 'NEET_UG')
  where code = 'cbse-test-confirmed' $$, '42501', null,
  'a syllabus version used by a published configuration cannot move to another track');

-- Condition 2: audit history.
reset role;
select ok((select count(*) from public.audit_log where entity = 'exam_configurations'
           and actor_id = 'b3333333-3333-4333-8333-333333333333') >= 4,
  'configuration changes are audited with the actor');
select ok(exists (select 1 from public.audit_log where action = 'exam_tracks.status_reason'
                  and after ->> 'reason' = 'syllabus not reviewed yet'),
  'status changes are audited with their reason');

select lives_ok($$ delete from auth.users where id = 'b3333333-3333-4333-8333-333333333333' $$,
  'the account that published (and retired) versions can still be deleted');

select * from finish();
rollback;
