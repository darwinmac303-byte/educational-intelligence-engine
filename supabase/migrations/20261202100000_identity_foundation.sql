-- Phase 1 / M1 — identity foundation.
--
-- Creates the tables the auth module owns (profiles, user_roles,
-- student_track_enrollments), the reference rows every enrolment points at
-- (education_boards, exam_tracks, classes), the append-only audit_log and
-- feature_flags. Design: docs/DATABASE_SCHEMA.md §2, §3, §9, §11.
--
-- Rules applied (CLAUDE.md §5, ADR-004, docs/SECURITY.md §3):
--   * RLS is enabled in the same migration that creates each table.
--   * Policies use (select auth.uid()) so the value is computed once per query.
--   * Privileges are granted explicitly per role; nothing relies on the
--     Supabase default grants to anon/authenticated.
--   * security definer functions live in schema `private` (not exposed by the
--     Data API) and set search_path = ''.
--   * Students never delete rows and never touch roles or the audit log.

-- ---------------------------------------------------------------------------
-- 0. Private schema for helper functions
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Reference data: boards, exam tracks, classes
-- ---------------------------------------------------------------------------
-- The four tracks stay separate (CLAUDE.md §5.4): each is its own row, and
-- nothing here implies a shared pattern, difficulty or marking scheme.

create table public.education_boards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9_]{1,31}$'),
  name text not null check (char_length(name) between 1 and 200),
  country text not null default 'IN' check (country ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.exam_tracks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9_]{1,31}$'),
  board_id uuid not null references public.education_boards (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 200),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exam_tracks_board_id_idx on public.exam_tracks (board_id);

create table public.classes (
  level text primary key check (level in ('9', '10', '11', '12', 'dropper')),
  label text not null check (char_length(label) between 1 and 50),
  sort_order smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger education_boards_set_updated_at before update on public.education_boards
  for each row execute function private.set_updated_at();
create trigger exam_tracks_set_updated_at before update on public.exam_tracks
  for each row execute function private.set_updated_at();
create trigger classes_set_updated_at before update on public.classes
  for each row execute function private.set_updated_at();

alter table public.education_boards enable row level security;
alter table public.exam_tracks enable row level security;
alter table public.classes enable row level security;

revoke all on table public.education_boards, public.exam_tracks, public.classes
  from anon, authenticated;
grant select on table public.education_boards, public.exam_tracks, public.classes
  to anon, authenticated;

create policy "Reference boards are public" on public.education_boards
  for select to anon, authenticated using (true);
create policy "Active exam tracks are public" on public.exam_tracks
  for select to anon, authenticated using (is_active);
create policy "Classes are public" on public.classes
  for select to anon, authenticated using (true);

-- Codes match docs/DATABASE_SCHEMA.md §3. These rows identify the exam bodies
-- and tracks only; syllabus, pattern and marking data arrive later through
-- the content pipeline with sources (docs/CONTENT_PIPELINE.md).
insert into public.education_boards (code, name) values
  ('CBSE', 'Central Board of Secondary Education'),
  ('NTA', 'National Testing Agency'),
  ('IIT_JAB', 'Joint Admission Board (IITs)');

insert into public.exam_tracks (code, board_id, name, sort_order)
select v.code, b.id, v.name, v.sort_order
from (values
  ('CBSE', 'CBSE', 'CBSE', 1),
  ('JEE_MAIN', 'NTA', 'JEE Main', 2),
  ('JEE_ADV', 'IIT_JAB', 'JEE Advanced', 3),
  ('NEET_UG', 'NTA', 'NEET (UG)', 4)
) as v (code, board_code, name, sort_order)
join public.education_boards b on b.code = v.board_code;

insert into public.classes (level, label, sort_order) values
  ('9', 'Class 9', 1),
  ('10', 'Class 10', 2),
  ('11', 'Class 11', 3),
  ('12', 'Class 12', 4),
  ('dropper', 'Dropper / repeat year', 5);

-- ---------------------------------------------------------------------------
-- 2. Roles
-- ---------------------------------------------------------------------------
create type public.app_role as enum (
  'student', 'contributor', 'reviewer', 'senior_reviewer',
  'rights_manager', 'content_admin', 'super_admin'
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  -- Qualification scope for reviewers (docs/CONTENT_PIPELINE.md §4.1).
  subject_ids uuid[] not null default '{}',
  track_ids uuid[] not null default '{}',
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_granted_by_idx on public.user_roles (granted_by);

alter table public.user_roles enable row level security;
-- No student access at all (docs/DATABASE_SCHEMA.md §11). Role checks go
-- through private.has_role(); grants are a service-role operation.
revoke all on table public.user_roles from anon, authenticated;

create or replace function private.has_role(required public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = required
  );
$$;
revoke all on function private.has_role(public.app_role) from public;
grant execute on function private.has_role(public.app_role) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  class_level text references public.classes (level) on delete restrict,
  -- Needed to determine minor status (DPDP, docs/SECURITY.md §7).
  date_of_birth date check (date_of_birth is null or date_of_birth >= date '1900-01-01'),
  -- English only at launch (owner decision B1, 2026-12-01).
  preferred_language text not null default 'en' check (preferred_language in ('en')),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_class_level_idx on public.profiles (class_level);

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
-- Column-level grant: id, created_at and updated_at are never client-writable.
grant update (display_name, class_level, date_of_birth, preferred_language, onboarding_completed_at)
  on table public.profiles to authenticated;

create policy "Students read their own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));
create policy "Students update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- No insert policy: rows are created by private.handle_new_user().
-- No delete policy: deleting the auth user cascades.

-- Create the profile and the default student role when Supabase Auth creates
-- a user (email sign-up or Google sign-in).
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
begin
  raw_name := nullif(btrim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), '');

  insert into public.profiles (id, display_name)
  values (new.id, left(raw_name, 80));

  insert into public.user_roles (user_id, role)
  values (new.id, 'student');

  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. Exam-track enrolments
-- ---------------------------------------------------------------------------
create table public.student_track_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  target_year smallint check (target_year is null or target_year between 2025 and 2100),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, track_id)
);
create index student_track_enrollments_track_id_idx on public.student_track_enrollments (track_id);
-- At most one primary track per student.
create unique index student_track_enrollments_one_primary_idx
  on public.student_track_enrollments (user_id) where is_primary;

create trigger student_track_enrollments_set_updated_at
  before update on public.student_track_enrollments
  for each row execute function private.set_updated_at();

alter table public.student_track_enrollments enable row level security;
revoke all on table public.student_track_enrollments from anon, authenticated;
grant select on table public.student_track_enrollments to authenticated;
grant insert (track_id, target_year, is_primary) on table public.student_track_enrollments
  to authenticated;
grant update (target_year, is_primary) on table public.student_track_enrollments
  to authenticated;

create policy "Students read their own enrolments" on public.student_track_enrollments
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Students enrol themselves in active tracks" on public.student_track_enrollments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.exam_tracks t where t.id = track_id and t.is_active)
  );
create policy "Students update their own enrolments" on public.student_track_enrollments
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null check (char_length(action) between 1 and 100),
  entity text not null check (char_length(entity) between 1 and 100),
  entity_id text,
  before jsonb,
  after jsonb,
  request_id text,
  at timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_actor_idx on public.audit_log (actor_id, at desc);

alter table public.audit_log enable row level security;
-- No student access (docs/DATABASE_SCHEMA.md §11). Admin read access arrives
-- with the admin module.
revoke all on table public.audit_log from anon, authenticated;
revoke update, delete, truncate on table public.audit_log from service_role;

create or replace function private.audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only (% rejected)', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function private.audit_log_is_append_only();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.audit_log_is_append_only();

-- Every change to a role is audited, whoever makes it.
create or replace function private.audit_user_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (
    (select auth.uid()),
    'user_roles.' || lower(tg_op),
    'user_roles',
    coalesce(new.user_id, old.user_id)::text,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.audit_user_roles() from public;

create trigger user_roles_audit
  after insert or update or delete on public.user_roles
  for each row execute function private.audit_user_roles();

-- ---------------------------------------------------------------------------
-- 6. Feature flags
-- ---------------------------------------------------------------------------
create table public.feature_flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  enabled boolean not null default false,
  rules jsonb not null default '{}'::jsonb,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger feature_flags_set_updated_at before update on public.feature_flags
  for each row execute function private.set_updated_at();

alter table public.feature_flags enable row level security;
revoke all on table public.feature_flags from anon, authenticated;
grant select on table public.feature_flags to anon, authenticated;
create policy "Feature flags are readable" on public.feature_flags
  for select to anon, authenticated using (true);

-- Global ads kill switch, off by default (CLAUDE.md §5.10).
insert into public.feature_flags (key, enabled, description) values
  ('ads.enabled', false, 'Global ads kill switch. Off removes every ad placement.');
