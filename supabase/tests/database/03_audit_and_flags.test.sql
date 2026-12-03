-- audit_log is append-only for every role; the ads kill switch defaults to off.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into public.audit_log (action, entity, entity_id) values ('test.event', 'test', '1');

select throws_ok($$ update public.audit_log set action = 'tampered' $$,
  '42501', null, 'audit_log rejects UPDATE even for the table owner');
select throws_ok($$ delete from public.audit_log $$,
  '42501', null, 'audit_log rejects DELETE even for the table owner');
select throws_ok($$ truncate public.audit_log $$,
  '42501', null, 'audit_log rejects TRUNCATE');

select is((select enabled from public.feature_flags where key = 'ads.enabled'), false,
  'the global ads kill switch is off by default');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ update public.feature_flags set enabled = true $$,
  '42501', null, 'students cannot change feature flags');

select * from finish();
rollback;
