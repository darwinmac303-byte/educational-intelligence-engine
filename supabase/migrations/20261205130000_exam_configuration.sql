-- ADR-033 (accepted with conditions by the owner, 2026-12-05): exam tracks
-- carry a status, and what differs by exam lives in versioned
-- configurations. The owner's seven conditions and where each is enforced:
--   1. versioned            exam_configurations (track, version), published rows immutable
--   2. full audit history   private.audit_exam_config() on both tables, always on
--   3. role-based           every write is a security-definer function that
--                           checks exams.configure (super_admin only)
--   4. validation           private.exam_configuration_problems() runs before
--                           every save and again before publishing
--   5. engine separation    a configuration is a closed set of exam rules
--                           (class levels, question formats, answer rules,
--                           marking scheme references, syllabus version);
--                           unknown keys are refused, and there is no field
--                           that reaches the engine's reasoning or verification
--   6. disable tracks       set_exam_track_status() to planned/internal/retired
--   7. no auto-activation   publishing does not adopt; adopting does not
--                           activate; activation is its own call and needs a
--                           confirmed syllabus on the adopted configuration
-- CBSE classes 8–10 may be configured (owner, 2026-12-05) but nothing here
-- offers them to students. Design: docs/DECISIONS.md ADR-033,
-- docs/architecture/PLATFORM_ARCHITECTURE.md §3.4 C.

-- ---------------------------------------------------------------------------
-- 1. Track status replaces is_active
-- ---------------------------------------------------------------------------
create type public.exam_track_status as enum ('planned', 'internal', 'beta', 'active', 'retired');

alter table public.exam_tracks
  add column status public.exam_track_status not null default 'planned';

-- ADR-033 item 5: nothing is active until the owner says so.
update public.exam_tracks set status = case code
  when 'JEE_ADV' then 'planned'::public.exam_track_status
  else 'internal'::public.exam_track_status end;

-- Who may see a track: everyone for active ones; for internal and beta ones
-- only staff and synthetic accounts (there are no invited testers yet).
create or replace function private.track_open_to_me(track_status public.exam_track_status)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select track_status = 'active'
    or (track_status in ('internal', 'beta')
        and (select auth.uid()) is not null
        and (exists (select 1 from public.profiles p
                     where p.id = (select auth.uid()) and p.is_synthetic)
             or private.has_permission('admin.access')));
$$;
revoke all on function private.track_open_to_me(public.exam_track_status) from public;
grant execute on function private.track_open_to_me(public.exam_track_status)
  to anon, authenticated, service_role;

drop policy "Active exam tracks are public" on public.exam_tracks;
create policy "Open exam tracks are visible" on public.exam_tracks
  for select to anon, authenticated using (private.track_open_to_me(status));

drop policy "Students enrol themselves in active tracks" on public.student_track_enrollments;
create policy "Students enrol themselves in open tracks" on public.student_track_enrollments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.exam_tracks t
                where t.id = track_id and private.track_open_to_me(t.status))
  );

-- start_attempt is long and unchanged apart from its track check, so it is
-- rewritten in place; the assertion stops the migration if the text moved.
do $$
declare
  def text := pg_get_functiondef(
    'public.start_attempt(text, public.attempt_mode, text, text, integer, integer)'::regprocedure);
  old_check constant text := 'where code = p_track and is_active;';
begin
  if position(old_check in def) = 0 then
    raise exception 'start_attempt no longer contains the is_active check';
  end if;
  execute replace(def, old_check, 'where code = p_track and private.track_open_to_me(status);');
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Versioned exam configurations
-- ---------------------------------------------------------------------------
create type public.exam_configuration_state as enum ('draft', 'published', 'retired');

create table public.exam_configurations (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  version integer not null check (version >= 1),
  state public.exam_configuration_state not null default 'draft',
  -- Class levels this configuration would offer (CBSE 8–12; others 11, 12, dropper).
  class_levels text[] not null default '{}',
  -- Question formats the exam uses (values of public.question_type).
  question_formats public.question_type[] not null default '{}',
  syllabus_version_id uuid references public.syllabus_versions (id) on delete restrict,
  -- Codes in public.marking_schemes belonging to this track.
  marking_scheme_codes text[] not null default '{}',
  -- Closed set of answer-format rules; see private.exam_configuration_problems().
  answer_rules jsonb not null default '{}'::jsonb,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz,
  retired_at timestamptz,
  unique (track_id, version),
  unique (id, track_id),
  constraint exam_configurations_published_stamp
    check ((state = 'draft') = (published_at is null))
);
-- At most one draft per track.
create unique index exam_configurations_one_draft_idx
  on public.exam_configurations (track_id) where state = 'draft';
create index exam_configurations_syllabus_version_idx
  on public.exam_configurations (syllabus_version_id);
create index exam_configurations_created_by_idx on public.exam_configurations (created_by);
create index exam_configurations_published_by_idx on public.exam_configurations (published_by);

alter table public.exam_configurations enable row level security;
revoke all on table public.exam_configurations from anon, authenticated;
-- No client policies: staff read through admin_exam_configurations().

alter table public.exam_tracks
  add column current_configuration_id uuid,
  add constraint exam_tracks_current_configuration_fk
    foreign key (current_configuration_id, id)
    references public.exam_configurations (id, track_id) on delete restrict;
create index exam_tracks_current_configuration_idx
  on public.exam_tracks (current_configuration_id);

-- Problems with a configuration, empty when valid. p_for_publish adds the
-- completeness checks a published version needs.
create or replace function private.exam_configuration_problems(
  p_config public.exam_configurations,
  p_for_publish boolean
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  problems text[] := '{}'::text[];
  board text;
  allowed_levels text[];
  key text;
  val jsonb;
  bad text;
begin
  select b.code into board
  from public.exam_tracks t join public.education_boards b on b.id = t.board_id
  where t.id = p_config.track_id;
  allowed_levels := case when board = 'CBSE' then array['8', '9', '10', '11', '12']
                         else array['11', '12', 'dropper'] end;

  select string_agg(l, ', ') into bad
  from unnest(p_config.class_levels) l where not (l = any(allowed_levels));
  if bad is not null then
    problems := problems || format('Class levels not allowed for this track: %s', bad);
  end if;
  if array_position(p_config.class_levels, null) is not null
     or array_position(p_config.marking_scheme_codes, null) is not null
     or array_position(p_config.question_formats, null) is not null then
    problems := problems || 'Lists cannot contain empty values'::text;
  end if;
  if cardinality(p_config.class_levels) <> cardinality(array(select distinct unnest(p_config.class_levels))) then
    problems := problems || 'Class levels are listed more than once'::text;
  end if;

  if p_config.syllabus_version_id is not null and not exists (
    select 1 from public.syllabus_versions v
    where v.id = p_config.syllabus_version_id and v.track_id = p_config.track_id
  ) then
    problems := problems || 'The syllabus version belongs to another track'::text;
  end if;

  select string_agg(c, ', ') into bad
  from unnest(p_config.marking_scheme_codes) c
  where not exists (select 1 from public.marking_schemes m
                    where m.code = c and m.track_id = p_config.track_id);
  if bad is not null then
    problems := problems || format('Marking schemes not found for this track: %s', bad);
  end if;

  if jsonb_typeof(p_config.answer_rules) <> 'object' then
    problems := problems || 'Answer rules must be an object'::text;
  else
    for key, val in select * from jsonb_each(p_config.answer_rules) loop
      if key = 'numeric_decimal_places' then
        if jsonb_typeof(val) <> 'number' or (val #>> '{}')::numeric not in (0, 1, 2, 3, 4) then
          problems := problems || 'numeric_decimal_places must be a whole number from 0 to 4'::text;
        end if;
      elsif key in ('integer_min', 'integer_max') then
        if jsonb_typeof(val) <> 'number' or (val #>> '{}')::numeric <> trunc((val #>> '{}')::numeric)
           or abs((val #>> '{}')::numeric) > 1000000 then
          problems := problems || format('%s must be a whole number between -1000000 and 1000000', key);
        end if;
      else
        -- Condition 5: a configuration holds exam rules only.
        problems := problems || format('Unknown answer rule: %s', key);
      end if;
    end loop;
    if jsonb_typeof(p_config.answer_rules -> 'integer_min') = 'number'
       and jsonb_typeof(p_config.answer_rules -> 'integer_max') = 'number'
       and (p_config.answer_rules ->> 'integer_min')::numeric > (p_config.answer_rules ->> 'integer_max')::numeric then
      problems := problems || 'integer_min is greater than integer_max'::text;
    end if;
  end if;

  if p_for_publish then
    if cardinality(p_config.class_levels) = 0 then
      problems := problems || 'Choose at least one class level'::text;
    end if;
    if cardinality(p_config.question_formats) = 0 then
      problems := problems || 'Choose at least one question format'::text;
    end if;
    if p_config.syllabus_version_id is null then
      problems := problems || 'Choose a syllabus version'::text;
    end if;
  end if;
  return problems;
end;
$$;
revoke all on function private.exam_configuration_problems(public.exam_configurations, boolean) from public;

-- Published versions are immutable; the only change allowed is retiring one
-- that is not the track's current configuration.
create or replace function private.exam_configuration_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Deleting an account sets created_by / published_by to null (on delete
  -- set null); retiring sets state and retired_at. Nothing else changes once
  -- a version has left draft.
  ignored constant text[] := array['state', 'retired_at', 'updated_at', 'created_by', 'published_by'];
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then
      raise exception 'Published configurations are kept; retire them instead' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.track_id <> old.track_id or new.version <> old.version then
    raise exception 'Track and version of a configuration are fixed' using errcode = '42501';
  end if;
  if old.state = 'draft' then
    return new;
  end if;
  if (to_jsonb(new) - ignored) <> (to_jsonb(old) - ignored)
     or (new.created_by is distinct from old.created_by and new.created_by is not null)
     or (new.published_by is distinct from old.published_by and new.published_by is not null)
     or (old.state = 'retired' and (new.state <> 'retired' or new.retired_at is distinct from old.retired_at))
     or (old.state = 'published' and new.state not in ('published', 'retired')) then
    raise exception 'A published or retired configuration cannot change; create a new version'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.exam_configuration_immutable() from public;
create trigger exam_configurations_immutable
  before update or delete on public.exam_configurations
  for each row execute function private.exam_configuration_immutable();
-- Condition 4 for every writer, the service role included: a row is valid
-- when written, and complete when it leaves draft.
create or replace function private.exam_configuration_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  problems text[];
begin
  if tg_op = 'INSERT' or old.state = 'draft' then
    if tg_op = 'INSERT' and new.state <> 'draft' then
      raise exception 'A configuration starts as a draft' using errcode = '42501';
    end if;
    problems := private.exam_configuration_problems(new, new.state <> 'draft');
    if cardinality(problems) > 0 then
      raise exception '%', array_to_string(problems, '; ') using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.exam_configuration_validate() from public;
create trigger exam_configurations_validate
  before insert or update on public.exam_configurations
  for each row execute function private.exam_configuration_validate();
create trigger exam_configurations_set_updated_at before update on public.exam_configurations
  for each row execute function private.set_updated_at();

-- Condition 2: audited whoever writes, including the service role.
create or replace function private.audit_exam_config()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.audit_exam_config() from public;
create trigger exam_configurations_audit
  after insert or update or delete on public.exam_configurations
  for each row execute function private.audit_exam_config();
create trigger exam_tracks_audit
  after insert or update or delete on public.exam_tracks
  for each row execute function private.audit_exam_config();

-- Condition 7 for every writer: a track is beta or active only while the
-- configuration in use is published and its syllabus version is confirmed.
-- Checked whenever the status or the configuration in use changes, so
-- putting a new version into use cannot reopen a track by the back door.
create or replace function private.track_open_requirements()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('beta', 'active') then
    if new.current_configuration_id is null then
      raise exception 'Put a published configuration into use before opening this track'
        using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.exam_configurations c
      join public.syllabus_versions v on v.id = c.syllabus_version_id
      where c.id = new.current_configuration_id and c.state = 'published' and v.status = 'confirmed'
    ) then
      raise exception 'The configuration in use needs a syllabus version confirmed by a person'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.track_open_requirements() from public;
create trigger exam_tracks_open_requirements
  before insert or update of status, current_configuration_id on public.exam_tracks
  for each row execute function private.track_open_requirements();

-- M2b: what a published configuration refers to cannot change under it.
create or replace function private.guard_configuration_references()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'marking_schemes' then
    if (tg_op = 'DELETE' or row(new.code, new.track_id, new.applies_to, new.correct, new.incorrect,
                                 new.unanswered, new.is_official)
                           is distinct from row(old.code, old.track_id, old.applies_to, old.correct,
                                                old.incorrect, old.unanswered, old.is_official))
       and exists (select 1 from public.exam_configurations c
                   where c.state <> 'draft' and old.code = any(c.marking_scheme_codes)) then
      raise exception 'A published exam configuration uses this marking scheme; add a new scheme instead'
        using errcode = '42501';
    end if;
  else -- syllabus_versions
    if (tg_op = 'DELETE' or new.track_id <> old.track_id
        or (old.status = 'confirmed' and new.status <> 'confirmed'
            and exists (select 1 from public.exam_tracks t
                        join public.exam_configurations c on c.id = t.current_configuration_id
                        where c.syllabus_version_id = old.id and t.status in ('beta', 'active'))))
       and exists (select 1 from public.exam_configurations c
                   where c.state <> 'draft' and c.syllabus_version_id = old.id) then
      raise exception 'A published exam configuration uses this syllabus version' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.guard_configuration_references() from public;
create trigger marking_schemes_configuration_guard
  before update or delete on public.marking_schemes
  for each row execute function private.guard_configuration_references();
create trigger syllabus_versions_configuration_guard
  before update or delete on public.syllabus_versions
  for each row execute function private.guard_configuration_references();

-- ---------------------------------------------------------------------------
-- 3. Staff functions (exams.read to read, exams.configure to change)
-- ---------------------------------------------------------------------------
create or replace function private.require_permission(required text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission(required) then
    raise exception '% permission required', required using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_permission(text) from public;

create or replace function private.track_by_code(p_track text)
returns public.exam_tracks
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.exam_tracks;
begin
  select * into t from public.exam_tracks where code = p_track;
  if not found then raise exception 'Unknown track' using errcode = 'P0002'; end if;
  return t;
end;
$$;
revoke all on function private.track_by_code(text) from public;

create or replace function public.admin_exam_configurations(p_track text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.exam_tracks;
begin
  perform private.require_permission('exams.read');
  t := private.track_by_code(p_track);
  return jsonb_build_object(
    'track', jsonb_build_object('code', t.code, 'name', t.name, 'status', t.status,
                                'current_configuration_id', t.current_configuration_id),
    'configurations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'version', c.version, 'state', c.state,
        'class_levels', to_jsonb(c.class_levels),
        'question_formats', to_jsonb(c.question_formats),
        'syllabus_version', v.code,
        'marking_scheme_codes', to_jsonb(c.marking_scheme_codes),
        'answer_rules', c.answer_rules,
        'notes', c.notes,
        'created_at', c.created_at, 'published_at', c.published_at, 'retired_at', c.retired_at,
        'is_current', c.id is not distinct from t.current_configuration_id,
        'problems', to_jsonb(private.exam_configuration_problems(c, c.state = 'draft'))
      ) order by c.version desc)
      from public.exam_configurations c
      left join public.syllabus_versions v on v.id = c.syllabus_version_id
      where c.track_id = t.id), '[]'::jsonb),
    'syllabus_versions', coalesce((
      select jsonb_agg(jsonb_build_object('code', v.code, 'status', v.status) order by v.code)
      from public.syllabus_versions v where v.track_id = t.id), '[]'::jsonb),
    'marking_schemes', coalesce((
      select jsonb_agg(m.code order by m.code) from public.marking_schemes m where m.track_id = t.id),
      '[]'::jsonb)
  );
end;
$$;

-- Starts a new draft version, copied from p_from (a version of the same
-- track) or empty.
create or replace function public.create_exam_configuration_draft(p_track text, p_from uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.exam_tracks;
  src public.exam_configurations;
  new_id uuid;
begin
  perform private.require_permission('exams.configure');
  t := private.track_by_code(p_track);
  if exists (select 1 from public.exam_configurations where track_id = t.id and state = 'draft') then
    raise exception 'This track already has a draft; edit or discard it first' using errcode = '23505';
  end if;
  if p_from is not null then
    select * into src from public.exam_configurations where id = p_from and track_id = t.id;
    if not found then raise exception 'Unknown configuration for this track' using errcode = 'P0002'; end if;
  end if;
  insert into public.exam_configurations
    (track_id, version, class_levels, question_formats, syllabus_version_id,
     marking_scheme_codes, answer_rules, notes, created_by)
  values (
    t.id,
    coalesce((select max(version) from public.exam_configurations where track_id = t.id), 0) + 1,
    coalesce(src.class_levels, '{}'), coalesce(src.question_formats, '{}'),
    src.syllabus_version_id, coalesce(src.marking_scheme_codes, '{}'),
    coalesce(src.answer_rules, '{}'::jsonb), src.notes, (select auth.uid())
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- Saves a draft. Refuses invalid values (condition 4); completeness is
-- checked only when publishing.
create or replace function public.update_exam_configuration_draft(
  p_id uuid,
  p_class_levels text[],
  p_question_formats public.question_type[],
  p_syllabus_version text,
  p_marking_scheme_codes text[],
  p_answer_rules jsonb,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.exam_configurations;
  problems text[];
begin
  perform private.require_permission('exams.configure');
  select * into c from public.exam_configurations where id = p_id for update;
  if not found then raise exception 'Unknown configuration' using errcode = 'P0002'; end if;
  if c.state <> 'draft' then
    raise exception 'Only a draft can be edited; create a new version' using errcode = '42501';
  end if;
  c.class_levels := coalesce(p_class_levels, '{}');
  c.question_formats := coalesce(p_question_formats, '{}');
  c.marking_scheme_codes := coalesce(p_marking_scheme_codes, '{}');
  c.answer_rules := coalesce(p_answer_rules, '{}'::jsonb);
  c.notes := nullif(btrim(p_notes), '');
  if p_syllabus_version is null or btrim(p_syllabus_version) = '' then
    c.syllabus_version_id := null;
  else
    select v.id into c.syllabus_version_id from public.syllabus_versions v
    where v.code = p_syllabus_version and v.track_id = c.track_id;
    if not found then raise exception 'Unknown syllabus version for this track' using errcode = '22023'; end if;
  end if;
  problems := private.exam_configuration_problems(c, false);
  if cardinality(problems) > 0 then
    raise exception '%', array_to_string(problems, '; ') using errcode = '22023';
  end if;
  update public.exam_configurations set
    class_levels = c.class_levels, question_formats = c.question_formats,
    syllabus_version_id = c.syllabus_version_id, marking_scheme_codes = c.marking_scheme_codes,
    answer_rules = c.answer_rules, notes = c.notes
  where id = p_id;
end;
$$;

create or replace function public.discard_exam_configuration_draft(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_permission('exams.configure');
  delete from public.exam_configurations where id = p_id and state = 'draft';
  if not found then raise exception 'No draft with that id' using errcode = 'P0002'; end if;
end;
$$;

-- Publishing freezes a version. It does not put the version into use.
create or replace function public.publish_exam_configuration(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.exam_configurations;
  problems text[];
begin
  perform private.require_permission('exams.configure');
  select * into c from public.exam_configurations where id = p_id for update;
  if not found then raise exception 'Unknown configuration' using errcode = 'P0002'; end if;
  if c.state <> 'draft' then raise exception 'Only a draft can be published' using errcode = '42501'; end if;
  problems := private.exam_configuration_problems(c, true);
  if cardinality(problems) > 0 then
    raise exception '%', array_to_string(problems, '; ') using errcode = '22023';
  end if;
  update public.exam_configurations
  set state = 'published', published_at = now(), published_by = (select auth.uid())
  where id = p_id;
end;
$$;

-- Puts a published version into use for its track. Does not change the
-- track's status (condition 7).
create or replace function public.adopt_exam_configuration(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.exam_configurations;
begin
  perform private.require_permission('exams.configure');
  select * into c from public.exam_configurations where id = p_id for update;
  if not found then raise exception 'Unknown configuration' using errcode = 'P0002'; end if;
  if c.state <> 'published' then
    raise exception 'Only a published configuration can be put into use' using errcode = '42501';
  end if;
  update public.exam_tracks set current_configuration_id = c.id where id = c.track_id;
end;
$$;

create or replace function public.retire_exam_configuration(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_permission('exams.configure');
  perform 1 from public.exam_configurations where id = p_id for update;
  if exists (select 1 from public.exam_tracks where current_configuration_id = p_id) then
    raise exception 'This configuration is in use; put another version into use first' using errcode = '42501';
  end if;
  update public.exam_configurations set state = 'retired', retired_at = now()
  where id = p_id and state = 'published';
  if not found then raise exception 'No published configuration with that id' using errcode = 'P0002'; end if;
end;
$$;

-- Track status. Disabling (planned, internal, retired) is always possible.
-- beta and active need a configuration in use whose syllabus version is
-- confirmed by a person, and a written reason; the change is audited.
create or replace function public.set_exam_track_status(
  p_track text,
  p_status public.exam_track_status,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.exam_tracks;
begin
  perform private.require_permission('exams.configure');
  t := private.track_by_code(p_track);
  if p_reason is null or char_length(btrim(p_reason)) < 10 then
    raise exception 'Give a reason of at least 10 characters' using errcode = '22023';
  end if;
  if p_status in ('beta', 'active') then
    if t.current_configuration_id is null then
      raise exception 'Put a published configuration into use before opening this track'
        using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.exam_configurations c
      join public.syllabus_versions v on v.id = c.syllabus_version_id
      where c.id = t.current_configuration_id and v.status = 'confirmed'
    ) then
      raise exception 'The configuration in use needs a syllabus version confirmed by a person'
        using errcode = '42501';
    end if;
  end if;
  update public.exam_tracks set status = p_status where id = t.id;
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values ((select auth.uid()), 'exam_tracks.status_reason', 'exam_tracks', t.id::text,
          jsonb_build_object('from', t.status, 'to', p_status, 'reason', btrim(p_reason)));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_exam_configurations(text)',
    'public.create_exam_configuration_draft(text, uuid)',
    'public.update_exam_configuration_draft(uuid, text[], public.question_type[], text, text[], jsonb, text)',
    'public.discard_exam_configuration_draft(uuid)',
    'public.publish_exam_configuration(uuid)',
    'public.adopt_exam_configuration(uuid)',
    'public.retire_exam_configuration(uuid)',
    'public.set_exam_track_status(text, public.exam_track_status, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Admin track list shows status instead of is_active
-- ---------------------------------------------------------------------------
do $$
declare
  def text := pg_get_functiondef('public.admin_exam_tracks()'::regprocedure);
  old_field constant text := '''is_active'', t.is_active,';
begin
  if position(old_field in def) = 0 then
    raise exception 'admin_exam_tracks no longer contains is_active';
  end if;
  execute replace(def, old_field,
    '''status'', t.status, ''current_configuration'', (select c.version from public.exam_configurations c where c.id = t.current_configuration_id),');
end;
$$;

alter table public.exam_tracks drop column is_active;
