-- M3: question bank. Design: docs/DATABASE_SCHEMA.md §4–§5,
-- docs/CONTENT_PIPELINE.md, ADR-022.
--
--   * Questions carry their provenance (origin, source, rights, workflow
--     state). Origin can never change after intake.
--   * Answers and explanations live in their own tables that students cannot
--     read, so an answer never reaches a client during an attempt. Students
--     get them only through the attempt functions (M5) after answering.
--   * Track applicability and difficulty are per track (question_track_map);
--     nothing assumes a question that suits JEE also suits CBSE or NEET.
--   * Students read only published questions. Local synthetic fixtures are
--     readable only while the `content.fixtures_visible` flag is on, which is
--     off by default and set only by the non-production seed. A fixture can
--     never be published.

create type public.question_type as enum (
  'mcq_single', 'mcq_multi', 'numerical', 'integer', 'assertion_reason', 'subjective'
);
create type public.content_origin as enum (
  'official_exam', 'licensed', 'owner_authored', 'ai_generated', 'synthetic_fixture'
);
create type public.rights_status as enum ('pending', 'cleared', 'expired', 'withdrawn');
create type public.workflow_state as enum (
  'draft', 'submitted', 'validating', 'validation_failed', 'in_review', 'changes_requested',
  'reviewed', 'approved', 'published', 'reopened', 'retired', 'rejected'
);
create type public.verification_status as enum (
  'verified', 'consistent_with_key', 'unverified', 'key_mismatch'
);
create type public.difficulty_source as enum ('heuristic', 'authored', 'calibrated');
create type public.classification_source as enum ('author', 'engine', 'reviewer');

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------
create or replace function private.can_manage_content()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('content_admin') or private.has_role('super_admin');
$$;

create or replace function private.is_content_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('content_admin') or private.has_role('super_admin')
      or private.has_role('reviewer') or private.has_role('senior_reviewer');
$$;

create or replace function private.flag_enabled(flag text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.enabled from public.feature_flags f where f.key = flag), false);
$$;

revoke all on function private.can_manage_content() from public;
revoke all on function private.is_content_staff() from public;
revoke all on function private.flag_enabled(text) from public;
grant execute on function private.can_manage_content() to authenticated, service_role;
grant execute on function private.is_content_staff() to authenticated, service_role;
grant execute on function private.flag_enabled(text) to authenticated, service_role;

insert into public.feature_flags (key, enabled, description) values
  ('content.fixtures_visible', false,
   'Show synthetic fixture questions to students. Non-production only; the local seed turns it on.');

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_.-]{1,95}$'),
  type public.question_type not null,
  stem text not null check (char_length(stem) between 1 and 10000),
  origin public.content_origin not null,
  official_exam_ref jsonb,
  source_id uuid references public.sources (id) on delete restrict,
  generation_record jsonb,
  rights_status public.rights_status not null default 'pending',
  workflow_state public.workflow_state not null default 'draft',
  version integer not null default 1 check (version >= 1),
  -- sha256 of the normalised stem and options; blocks exact duplicates.
  content_hash text not null unique check (content_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_official_ref_only_for_official
    check (origin = 'official_exam' or official_exam_ref is null),
  constraint questions_generated_needs_record
    check (origin not in ('ai_generated', 'synthetic_fixture') or generation_record is not null),
  constraint questions_published_needs_rights
    check (workflow_state <> 'published' or rights_status = 'cleared'),
  constraint questions_fixture_never_published
    check (origin <> 'synthetic_fixture' or workflow_state <> 'published'),
  -- AI-generated questions need two human approvals (CLAUDE.md §5.5). The
  -- review tables that record them do not exist yet, so until they do an
  -- AI-generated question cannot be published at all.
  constraint questions_ai_generated_not_publishable_yet
    check (origin <> 'ai_generated' or workflow_state <> 'published')
);
create index questions_workflow_idx on public.questions (workflow_state);

create trigger questions_set_updated_at before update on public.questions
  for each row execute function private.set_updated_at();

create or replace function private.guard_question_origin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origin is distinct from old.origin then
    raise exception 'A question''s origin cannot change after intake' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger questions_guard_origin before update on public.questions
  for each row execute function private.guard_question_origin();

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  label text not null check (label ~ '^[A-H]$'),
  body text not null check (char_length(body) between 1 and 2000),
  sort_order smallint not null default 0,
  unique (question_id, label)
);

-- The key is the engine's AnswerKey (src/server/engine/types.ts), checked
-- by the ingestion service with Zod before it is stored.
create table public.question_answers (
  question_id uuid primary key references public.questions (id) on delete cascade,
  key jsonb not null check (jsonb_typeof(key) = 'object' and key ? 'type'),
  verification public.verification_status not null default 'unverified',
  verification_detail text,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger question_answers_set_updated_at before update on public.question_answers
  for each row execute function private.set_updated_at();

create table public.explanations (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 20000),
  method_label text,
  -- An executable ReferenceSolution; the engine recomputes the answer from it.
  reference_solution jsonb,
  workflow_state public.workflow_state not null default 'draft',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index explanations_question_idx on public.explanations (question_id);
create trigger explanations_set_updated_at before update on public.explanations
  for each row execute function private.set_updated_at();

create table public.question_topics (
  question_id uuid not null references public.questions (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete restrict,
  is_primary boolean not null default false,
  classified_by public.classification_source not null,
  score numeric(8, 3),
  primary key (question_id, topic_id)
);
create index question_topics_topic_idx on public.question_topics (topic_id);

create table public.question_track_map (
  question_id uuid not null references public.questions (id) on delete cascade,
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  difficulty smallint not null check (difficulty between 1 and 5),
  difficulty_source public.difficulty_source not null,
  primary key (question_id, track_id)
);
create index question_track_map_track_idx on public.question_track_map (track_id, difficulty);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
-- The shared audit function also records question_id for tables keyed by it.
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
    coalesce(
      to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id',
      to_jsonb(new) ->> 'version_id', to_jsonb(old) ->> 'version_id',
      to_jsonb(new) ->> 'question_id', to_jsonb(old) ->> 'question_id'
    ),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.audit_curriculum() from public;

create or replace function private.question_visible(qid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.questions q
    where q.id = qid
      and (
        q.workflow_state = 'published'
        or (q.origin = 'synthetic_fixture' and private.flag_enabled('content.fixtures_visible'))
        or private.is_content_staff()
      )
  );
$$;
revoke all on function private.question_visible(uuid) from public;
grant execute on function private.question_visible(uuid) to authenticated, service_role;

do $$
declare
  t text;
  readable text;
begin
  foreach t in array array[
    'questions', 'question_options', 'question_answers', 'explanations',
    'question_topics', 'question_track_map'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    readable := case t
      -- Row columns are used directly (not question_visible) so INSERT ...
      -- RETURNING sees the new row.
      when 'questions' then 'workflow_state = ''published'' or (origin = ''synthetic_fixture'' and (select private.flag_enabled(''content.fixtures_visible''))) or (select private.is_content_staff())'
      -- Answers and explanations: staff only. Students get them after
      -- answering, through the attempt functions.
      when 'question_answers' then '(select private.is_content_staff())'
      when 'explanations' then '(select private.is_content_staff())'
      else '(select private.question_visible(question_id))'
    end;
    execute format('create policy "Visible questions are readable" on public.%I for select to authenticated using (%s)', t, readable);
    execute format('create policy "Content admins insert questions" on public.%I for insert to authenticated with check ((select private.can_manage_content()))', t);
    execute format('create policy "Content admins update questions" on public.%I for update to authenticated using ((select private.can_manage_content())) with check ((select private.can_manage_content()))', t);
    execute format('create policy "Content admins delete questions" on public.%I for delete to authenticated using ((select private.can_manage_content()))', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row when (auth.uid() is not null) execute function private.audit_curriculum()',
      t || '_audit', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Intake: one transaction per question, run with the caller's rights (RLS
-- applies). The ingestion service (src/server/questions) validates the
-- payload and verifies the key with the engine before calling this.
-- ---------------------------------------------------------------------------
create or replace function public.ingest_question(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  qid uuid;
begin
  if not private.can_manage_content() then
    raise exception 'Only content admins can add questions' using errcode = '42501';
  end if;

  insert into public.questions (code, type, stem, origin, source_id, generation_record, content_hash)
  values (
    payload ->> 'code',
    (payload ->> 'type')::public.question_type,
    payload ->> 'stem',
    (payload ->> 'origin')::public.content_origin,
    (payload ->> 'source_id')::uuid,
    payload -> 'generation_record',
    payload ->> 'content_hash'
  )
  returning id into qid;

  insert into public.question_options (question_id, label, body, sort_order)
  select qid, o.key, o.value #>> '{}', (row_number() over (order by o.key))::smallint
  from jsonb_each(coalesce(payload -> 'options', '{}'::jsonb)) o;

  insert into public.question_answers (question_id, key, verification, verification_detail, verified_at)
  values (
    qid,
    payload -> 'key',
    (payload ->> 'verification')::public.verification_status,
    payload ->> 'verification_detail',
    case when payload ->> 'verification' <> 'unverified' then now() end
  );

  insert into public.explanations (question_id, body, method_label, reference_solution)
  values (
    qid,
    payload ->> 'explanation',
    case when payload ? 'solution' then 'computed' end,
    payload -> 'solution'
  );

  insert into public.question_topics (question_id, topic_id, is_primary, classified_by, score)
  select qid, (t ->> 'topic_id')::uuid, true, (t ->> 'classified_by')::public.classification_source,
         (t ->> 'score')::numeric
  from jsonb_array_elements(payload -> 'tracks') t;

  insert into public.question_track_map (question_id, track_id, difficulty, difficulty_source)
  select qid, (t ->> 'track_id')::uuid, (t ->> 'difficulty')::smallint, 'heuristic'
  from jsonb_array_elements(payload -> 'tracks') t;

  return qid;
end;
$$;
revoke all on function public.ingest_question(jsonb) from public, anon;
grant execute on function public.ingest_question(jsonb) to authenticated;
