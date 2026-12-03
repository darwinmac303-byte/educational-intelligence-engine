-- Knowledge Layer (P1-M1; ADR-030, docs/PHASE1_APPROVAL.md §3).
--
-- The canonical copy of every entry is a reviewed YAML file under knowledge/;
-- these tables mirror it (supabase/seed/knowledge.sql, built by
-- scripts/build-knowledge-seed.ts). The seed and the service role write;
-- no signed-in user writes entries directly, so the files stay canonical.
--
-- Every entry carries provenance, version, validation status and usage
-- permissions. Effective uses are the entry's permitted uses intersected with
-- the active licence of its registry source, computed when the seed is built.
--
-- Track separation: an entry is mapped to a track only explicitly, row by
-- row in knowledge_track_map, and only to a chapter of that track's own
-- syllabus (checked by trigger). Nothing is implied across tracks.

create type public.knowledge_store as enum (
  'sub_concept', 'formula', 'constant', 'element', 'fact_card', 'misconception', 'solution'
);
-- Fixed status words; only human reviews move an entry past agent_prechecked.
create type public.knowledge_status as enum (
  'draft', 'agent_prechecked', 'reviewed', 'adjudicated', 'approved', 'retired'
);

-- ---------------------------------------------------------------------------
-- 1. Entries
-- ---------------------------------------------------------------------------
create table public.knowledge_entries (
  id text primary key check (id ~ '^[a-z][a-z0-9_.-]{1,95}$'),
  store public.knowledge_store not null,
  version integer not null check (version >= 1),
  status public.knowledge_status not null default 'draft',
  origin text not null check (origin in ('eie_engineering', 'owner_authored', 'official_public_data')),
  author text not null check (author ~ '^(agent|owner|reviewer):[a-z0-9_-]{2,40}$|^owner$'),
  -- Registry source code (content/registry/sources.yaml). Not a foreign key:
  -- the registry is canonical in git and not every source is mirrored.
  source_code text not null check (source_code ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  -- The store-specific fields (formula expression, variables, statement ...).
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  permitted_uses public.content_use[] not null default '{}',
  effective_uses public.content_use[] not null default '{}',
  -- Human review records: [{reviewer, outcome, date, note?}].
  reviews jsonb not null default '[]'::jsonb check (jsonb_typeof(reviews) = 'array'),
  -- Hash of the knowledge/ files this row was built from.
  knowledge_version text not null check (knowledge_version ~ '^[0-9a-f]{16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knowledge_effective_within_permitted check (effective_uses <@ permitted_uses),
  -- Defence in depth for the checker's review rule (two distinct accepts).
  constraint knowledge_reviewed_needs_reviews check (
    status not in ('reviewed', 'adjudicated', 'approved') or jsonb_array_length(reviews) >= 2
  ),
  -- Agent-drafted entries never reach students without human review.
  constraint knowledge_agent_entries_not_displayed check (
    author !~ '^agent:' or status in ('reviewed', 'adjudicated', 'approved') or not ('display' = any (effective_uses))
  )
);
create index knowledge_entries_store_idx on public.knowledge_entries (store, status);
create trigger knowledge_entries_set_updated_at before update on public.knowledge_entries
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Explicit per-track teaching map
-- ---------------------------------------------------------------------------
create table public.knowledge_track_map (
  entry_id text not null references public.knowledge_entries (id) on delete cascade,
  track_id uuid not null references public.exam_tracks (id) on delete restrict,
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  primary key (entry_id, track_id, chapter_id)
);
create index knowledge_track_map_track_idx on public.knowledge_track_map (track_id, chapter_id);
create index knowledge_track_map_chapter_idx on public.knowledge_track_map (chapter_id);

-- A chapter can be mapped for a track only if that track's syllabus has it.
create or replace function private.guard_knowledge_track_map()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.chapter_track_map ctm
    join public.syllabus_versions sv on sv.id = ctm.version_id
    where ctm.chapter_id = new.chapter_id and sv.track_id = new.track_id
  ) then
    raise exception 'chapter % is not in a syllabus of track %', new.chapter_id, new.track_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_knowledge_track_map() from public;
create trigger knowledge_track_map_guard before insert or update on public.knowledge_track_map
  for each row execute function private.guard_knowledge_track_map();

-- ---------------------------------------------------------------------------
-- 3. Concept graph (concept ids from the library or sub-concepts)
-- ---------------------------------------------------------------------------
create table public.concept_edges (
  from_concept text not null check (from_concept ~ '^[a-z]{3}\.[a-z0-9_.]{2,95}$'),
  to_concept text not null check (to_concept ~ '^[a-z]{3}\.[a-z0-9_.]{2,95}$'),
  kind text not null check (kind in ('prerequisite', 'explains')),
  status public.knowledge_status not null default 'draft',
  author text not null check (author ~ '^(agent|owner|reviewer):[a-z0-9_-]{2,40}$|^owner$'),
  knowledge_version text not null check (knowledge_version ~ '^[0-9a-f]{16}$'),
  primary key (from_concept, to_concept, kind),
  check (from_concept <> to_concept)
);
create index concept_edges_to_idx on public.concept_edges (to_concept);

-- ---------------------------------------------------------------------------
-- 4. Question-to-concept relationships
-- ---------------------------------------------------------------------------
create table public.question_concepts (
  question_id uuid not null references public.questions (id) on delete cascade,
  concept_id text not null check (concept_id ~ '^[a-z]{3}\.[a-z0-9_.]{2,95}$'),
  role text not null check (role in ('tests', 'uses', 'distractor_targets')),
  assigned_by public.classification_source not null,
  status public.mapping_status not null default 'suggested',
  score numeric(8, 3),
  confirmed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (question_id, concept_id, role),
  constraint question_concepts_status check (status <> 'unmapped'),
  -- The engine only suggests (EIE-02 has not met its release gate).
  constraint question_concepts_engine_suggests check (assigned_by <> 'engine' or status = 'suggested'),
  constraint question_concepts_confirmed_by check (status <> 'confirmed' or confirmed_by is not null)
);
create index question_concepts_concept_idx on public.question_concepts (concept_id, status);
create trigger question_concepts_set_updated_at before update on public.question_concepts
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------------
alter table public.knowledge_entries enable row level security;
alter table public.knowledge_track_map enable row level security;
alter table public.concept_edges enable row level security;
alter table public.question_concepts enable row level security;

revoke all on table public.knowledge_entries, public.knowledge_track_map, public.concept_edges,
  public.question_concepts from anon, authenticated;
grant select on table public.knowledge_entries, public.knowledge_track_map, public.concept_edges
  to anon, authenticated;
grant select, insert, update, delete on table public.question_concepts to authenticated;

-- Students and visitors see only approved entries whose licence allows display.
create policy "Approved displayable knowledge is readable" on public.knowledge_entries
  for select to anon, authenticated
  using (status = 'approved' and 'display' = any (effective_uses));
create policy "Content staff read all knowledge" on public.knowledge_entries
  for select to authenticated
  using ((select private.is_content_staff()));

-- The map is visible exactly when its entry is (the subquery applies the entry's RLS).
create policy "Track map follows entry visibility" on public.knowledge_track_map
  for select to anon, authenticated
  using (exists (select 1 from public.knowledge_entries e where e.id = entry_id));

create policy "Approved edges are readable" on public.concept_edges
  for select to anon, authenticated
  using (status = 'approved');
create policy "Content staff read all edges" on public.concept_edges
  for select to authenticated
  using ((select private.is_content_staff()));

create policy "Content staff read question concepts" on public.question_concepts
  for select to authenticated
  using ((select private.is_content_staff()));
create policy "Content admins add question concepts" on public.question_concepts
  for insert to authenticated
  with check ((select private.can_manage_content()));
create policy "Content admins update question concepts" on public.question_concepts
  for update to authenticated
  using ((select private.can_manage_content()))
  with check ((select private.can_manage_content()));
create policy "Content admins delete question concepts" on public.question_concepts
  for delete to authenticated
  using ((select private.can_manage_content()));
create trigger question_concepts_audit after insert or update or delete on public.question_concepts
  for each row when (auth.uid() is not null) execute function private.audit_curriculum();
