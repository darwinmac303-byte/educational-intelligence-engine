-- Phase 1 / M2 — curriculum infrastructure.
--
-- Hierarchy (owner, 2026-12-02): exam track → class/level → subject → unit →
-- chapter → topic.
--
-- Two layers keep tracks separate without duplicating shared records
-- (CLAUDE.md §5.4, docs/DATABASE_SCHEMA.md §3):
--   * Catalogue, shared by every track: subjects, chapters, topics.
--   * Track-specific syllabus, per published version and exam cycle:
--     syllabus_versions → syllabus_units → chapter_track_map →
--     topic_track_map, each citing its official source and page.
-- A chapter is shared between tracks only when a mapping row says so
-- explicitly; nothing is inferred from matching names.
--
-- Integrity is declarative where possible: composite foreign keys make a
-- unit, its chapters and their topics belong to the same version and the
-- same subject. A confirmed version is frozen; changes need a new version.

-- ---------------------------------------------------------------------------
-- 0. Types
-- ---------------------------------------------------------------------------
create type public.syllabus_status as enum ('draft', 'confirmed', 'superseded', 'retired');
create type public.source_kind as enum (
  'official_syllabus', 'official_bulletin', 'official_paper', 'textbook', 'publisher', 'owner', 'model'
);

-- Reusable write policy helper: curriculum is managed by content admins.
create or replace function private.can_manage_curriculum()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('content_admin') or private.has_role('super_admin');
$$;
revoke all on function private.can_manage_curriculum() from public;
-- anon needs execute too: the read policy on syllabus_versions calls it (it
-- returns false when there is no signed-in user).
grant execute on function private.can_manage_curriculum() to anon, authenticated, service_role;
grant execute on function private.has_role(public.app_role) to anon;

-- ---------------------------------------------------------------------------
-- 1. Sources (provenance; docs/DATABASE_SCHEMA.md §4)
-- ---------------------------------------------------------------------------
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  kind public.source_kind not null,
  title text not null check (char_length(title) between 1 and 300),
  publisher text not null check (char_length(publisher) between 1 and 200),
  url text check (url is null or url ~ '^https://'),
  exam_cycle text,
  retrieved_on date,
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint check (size_bytes is null or size_bytes > 0),
  pages integer check (pages is null or pages > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- An official document must be identifiable and verifiable.
  constraint sources_official_are_verifiable check (
    kind not in ('official_syllabus', 'official_bulletin', 'official_paper')
    or (url is not null and sha256 is not null and retrieved_on is not null)
  )
);

-- ---------------------------------------------------------------------------
-- 2. Shared catalogue
-- ---------------------------------------------------------------------------
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{1,63}$'),
  name text not null check (char_length(name) between 1 and 100),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,95}$'),
  name text not null check (char_length(name) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id)
);
create index chapters_subject_id_idx on public.chapters (subject_id);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,127}$'),
  -- Official topic text can be long (one JEE Main entry is ~950 characters).
  name text not null check (char_length(name) between 1 and 4000),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, chapter_id)
);
create index topics_chapter_id_idx on public.topics (chapter_id);

-- ---------------------------------------------------------------------------
-- 3. Track-specific syllabus versions
-- ---------------------------------------------------------------------------
create table public.syllabus_versions (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  exam_cycle text not null check (char_length(exam_cycle) between 1 and 100),
  description text,
  status public.syllabus_status not null default 'draft',
  -- The version students see for this track; at most one per track.
  is_current boolean not null default false,
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_on date,
  -- Known gaps, shown to users and admins (e.g. "pattern not recorded").
  known_gaps text[] not null default '{}',
  -- How the official document was mapped (e.g. "units only; one chapter per unit").
  notes text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, track_id),
  constraint syllabus_versions_confirmation check (
    (status = 'confirmed') = (confirmed_on is not null) or status in ('superseded', 'retired')
  )
);
create unique index syllabus_versions_one_current_idx
  on public.syllabus_versions (track_id) where is_current;
create index syllabus_versions_track_idx on public.syllabus_versions (track_id);

create table public.syllabus_version_sources (
  version_id uuid not null references public.syllabus_versions (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete restrict,
  primary key (version_id, source_id)
);
create index syllabus_version_sources_source_idx on public.syllabus_version_sources (source_id);

create table public.syllabus_units (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.syllabus_versions (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete restrict,
  -- Null when the official document does not assign a class (JEE, NEET).
  class_level text references public.classes (level) on delete restrict,
  code text not null check (code ~ '^[a-z0-9][a-z0-9_-]{1,95}$'),
  name text not null check (char_length(name) between 1 and 300),
  sort_order smallint not null default 0,
  source_id uuid references public.sources (id) on delete restrict,
  source_page integer check (source_page is null or source_page > 0),
  source_section text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, code),
  unique (id, version_id, subject_id)
);
create index syllabus_units_subject_idx on public.syllabus_units (subject_id);
create index syllabus_units_class_idx on public.syllabus_units (class_level);
create index syllabus_units_source_idx on public.syllabus_units (source_id);

create table public.chapter_track_map (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.syllabus_versions (id) on delete cascade,
  unit_id uuid not null,
  subject_id uuid not null,
  chapter_id uuid not null,
  sort_order smallint not null default 0,
  -- Official weight (e.g. marks) when the source gives one.
  weight numeric(6, 2) check (weight is null or weight > 0),
  learning_objectives jsonb not null default '[]'::jsonb,
  is_deleted_from_syllabus boolean not null default false,
  source_id uuid references public.sources (id) on delete restrict,
  source_page integer check (source_page is null or source_page > 0),
  source_section text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, chapter_id),
  unique (id, version_id),
  unique (id, chapter_id),
  -- Unit, version and subject must agree; chapter must be of that subject.
  foreign key (unit_id, version_id, subject_id)
    references public.syllabus_units (id, version_id, subject_id) on delete cascade,
  foreign key (chapter_id, subject_id) references public.chapters (id, subject_id) on delete restrict
);
create index chapter_track_map_unit_idx on public.chapter_track_map (unit_id, version_id, subject_id);
create index chapter_track_map_chapter_idx on public.chapter_track_map (chapter_id, subject_id);
create index chapter_track_map_version_idx on public.chapter_track_map (version_id);
create index chapter_track_map_source_idx on public.chapter_track_map (source_id);

create table public.topic_track_map (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.syllabus_versions (id) on delete cascade,
  chapter_map_id uuid not null,
  chapter_id uuid not null,
  topic_id uuid not null,
  sort_order smallint not null default 0,
  is_deleted_from_syllabus boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, topic_id),
  constraint topic_track_map_chapter_map_fkey foreign key (chapter_map_id, version_id)
    references public.chapter_track_map (id, version_id) on delete cascade,
  constraint topic_track_map_chapter_map_chapter_fkey foreign key (chapter_map_id, chapter_id)
    references public.chapter_track_map (id, chapter_id) on delete cascade,
  foreign key (topic_id, chapter_id) references public.topics (id, chapter_id) on delete restrict
);
create index topic_track_map_chapter_map_idx on public.topic_track_map (chapter_map_id, version_id);
create index topic_track_map_chapter_map_chapter_idx on public.topic_track_map (chapter_map_id, chapter_id);
create index topic_track_map_topic_idx on public.topic_track_map (topic_id, chapter_id);

-- ---------------------------------------------------------------------------
-- 4. Triggers: updated_at, and freezing confirmed versions
-- ---------------------------------------------------------------------------
create trigger sources_set_updated_at before update on public.sources
  for each row execute function private.set_updated_at();
create trigger subjects_set_updated_at before update on public.subjects
  for each row execute function private.set_updated_at();
create trigger chapters_set_updated_at before update on public.chapters
  for each row execute function private.set_updated_at();
create trigger topics_set_updated_at before update on public.topics
  for each row execute function private.set_updated_at();
create trigger syllabus_versions_set_updated_at before update on public.syllabus_versions
  for each row execute function private.set_updated_at();
create trigger syllabus_units_set_updated_at before update on public.syllabus_units
  for each row execute function private.set_updated_at();
create trigger chapter_track_map_set_updated_at before update on public.chapter_track_map
  for each row execute function private.set_updated_at();
create trigger topic_track_map_set_updated_at before update on public.topic_track_map
  for each row execute function private.set_updated_at();

-- Rows that belong to a confirmed (or superseded/retired) version cannot be
-- added, changed or removed: a corrected syllabus is a new version.
create or replace function private.guard_frozen_version()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_status public.syllabus_status;
begin
  v_id := case when tg_op = 'DELETE' then old.version_id else new.version_id end;
  select status into v_status from public.syllabus_versions where id = v_id;
  if v_status is not null and v_status <> 'draft' then
    raise exception 'syllabus version is % and cannot be changed; create a new version', v_status
      using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.version_id <> new.version_id then
    raise exception 'rows cannot move between syllabus versions' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger syllabus_units_frozen before insert or update or delete on public.syllabus_units
  for each row execute function private.guard_frozen_version();
create trigger chapter_track_map_frozen before insert or update or delete on public.chapter_track_map
  for each row execute function private.guard_frozen_version();
create trigger topic_track_map_frozen before insert or update or delete on public.topic_track_map
  for each row execute function private.guard_frozen_version();

-- A version's own content fields freeze once it leaves draft; only its
-- status may move forward (confirmed → superseded → retired) and is_current
-- may change.
create or replace function private.guard_version_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' and (
       new.track_id <> old.track_id or new.code <> old.code or new.exam_cycle <> old.exam_cycle
       or new.confirmed_on is distinct from old.confirmed_on
       or new.status = 'draft'
     ) then
    raise exception 'syllabus version % is % and its content cannot be changed', old.code, old.status
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger syllabus_versions_guard before update on public.syllabus_versions
  for each row execute function private.guard_version_row();

-- ---------------------------------------------------------------------------
-- 5. RLS: everyone reads the curriculum; only content admins write
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'sources', 'subjects', 'chapters', 'topics', 'syllabus_versions',
    'syllabus_version_sources', 'syllabus_units', 'chapter_track_map', 'topic_track_map'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on table public.%I to authenticated', t);
    execute format(
      'create policy "Curriculum is readable" on public.%I for select to anon, authenticated using (%s)',
      t,
      case when t = 'syllabus_versions' then 'status <> ''retired'' or (select private.can_manage_curriculum())'
           else 'true' end
    );
    execute format(
      'create policy "Content admins insert curriculum" on public.%I for insert to authenticated with check ((select private.can_manage_curriculum()))', t);
    execute format(
      'create policy "Content admins update curriculum" on public.%I for update to authenticated using ((select private.can_manage_curriculum())) with check ((select private.can_manage_curriculum()))', t);
    execute format(
      'create policy "Content admins delete curriculum" on public.%I for delete to authenticated using ((select private.can_manage_curriculum()))', t);
  end loop;
end;
$$;

-- Curriculum changes are audited, whoever makes them.
create or replace function private.audit_curriculum()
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
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'version_id', to_jsonb(old) ->> 'version_id'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.audit_curriculum() from public;

-- Audit only changes made by signed-in people (seed and migrations run as
-- the database owner with no auth.uid(), which would flood the log).
do $$
declare
  t text;
begin
  foreach t in array array[
    'sources', 'subjects', 'chapters', 'topics', 'syllabus_versions',
    'syllabus_version_sources', 'syllabus_units', 'chapter_track_map', 'topic_track_map'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row when (auth.uid() is not null) execute function private.audit_curriculum()',
      t || '_audit', t);
  end loop;
end;
$$;
