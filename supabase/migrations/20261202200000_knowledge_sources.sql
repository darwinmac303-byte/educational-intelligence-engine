-- Knowledge infrastructure: source registry, licences, content tiers, and the
-- extracted documents and segments that the ingestion pipeline produces.
-- Design: docs/CONTENT_PIPELINE.md §6, docs/DATABASE_SCHEMA.md §4, ADR-026.
--
-- The rule this migration enforces: content can be used for a purpose only
-- when the source's tier allows that purpose AND an active licence row for
-- the source lists it. Nothing is permitted by default, free availability is
-- not permission, and every check happens in the database (not only in the
-- app), so a bug in a service cannot leak restricted text into the question
-- bank, a training export or a retrieval index.

-- ---------------------------------------------------------------------------
-- 0. Types
-- ---------------------------------------------------------------------------
-- How content is held. Tiers are ceilings: the licence can only narrow them.
--   open            openly licensed and the licence allows commercial use
--   official_public official public documents (syllabi, papers, bulletins)
--   licensed        under a signed agreement with the rights holder
--   restricted      held for internal reference only (rights unclear, a
--                   non-commercial licence, or a licence that forbids more)
--   internal        written by or for EIE (owner-authored, contributors)
--   synthetic       generated test material; never used to train models
create type public.content_tier as enum (
  'open', 'official_public', 'licensed', 'restricted', 'internal', 'synthetic'
);

-- What content may be used for. Each is granted separately by a licence.
-- The AI uses are deliberately separate (docs/AI_DATA_GOVERNANCE.md §2):
--   store                     internal processing: keep a private copy, extract, index locally
--   ai_retrieval              EIE's retrieval may return it as context for an answer
--   third_party_ai_processing it may be sent to an external AI provider for inference
--   model_evaluation          it may be used to evaluate a model (offline)
--   ai_training               it may be used to train or fine-tune a model
-- Retrieval, evaluation or training through a hosted model needs BOTH the
-- use itself and third_party_ai_processing (see segments_for_use).
create type public.content_use as enum (
  'store',                     -- keep a private copy and extract it (internal processing)
  'display',                   -- show to students (as published content)
  'derive_questions',          -- write new questions or explanations based on it
  'ai_retrieval',              -- index it for retrieval by the AI tutor or engine
  'ai_training',               -- use it to train or fine-tune a model
  'model_evaluation',          -- use it in offline model evaluation
  'external_share',            -- give or redistribute it to a third party (not AI inference)
  'third_party_ai_processing'  -- send it to an external AI provider's model for inference
);

create type public.licence_basis as enum (
  'open_licence', 'official_terms', 'publisher_agreement', 'contributor_agreement',
  'owner_authored', 'public_domain', 'synthetic'
);
create type public.licence_status as enum ('draft', 'active', 'expired', 'withdrawn', 'refused');
create type public.material_type as enum (
  'textbook', 'module', 'question_bank', 'solutions', 'notes', 'previous_paper',
  'sample_paper', 'marking_scheme', 'syllabus', 'bulletin', 'other'
);
create type public.segment_kind as enum (
  'chapter_heading', 'section_heading', 'text', 'question', 'solution', 'answer_key', 'formula'
);
create type public.extraction_status as enum ('pending', 'extracted', 'needs_ocr', 'failed');
create type public.mapping_status as enum ('unmapped', 'suggested', 'confirmed', 'rejected');

-- ---------------------------------------------------------------------------
-- 1. Rights roles
-- ---------------------------------------------------------------------------
create or replace function private.can_manage_rights()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('rights_manager') or private.has_role('super_admin');
$$;
revoke all on function private.can_manage_rights() from public;
grant execute on function private.can_manage_rights() to authenticated, service_role;

create or replace function private.can_read_sources()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_content_staff() or private.can_manage_rights();
$$;
revoke all on function private.can_read_sources() from public;
grant execute on function private.can_read_sources() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Source registry: the existing sources table gains bibliographic and
--    rights metadata. Existing rows (official syllabi) become
--    official_public; anything new defaults to restricted until a rights
--    manager says otherwise.
-- ---------------------------------------------------------------------------
alter table public.sources
  add column tier public.content_tier,
  add column material public.material_type,
  add column authors text[] not null default '{}',
  add column edition text check (edition is null or char_length(edition) between 1 and 60),
  add column publication_year smallint check (publication_year is null or publication_year between 1900 and 2100),
  add column isbn text check (isbn is null or isbn ~ '^(97[89])?[0-9]{9}[0-9X]$'),
  add column language text not null default 'en' check (language ~ '^[a-z]{2}$'),
  add column subject_codes text[] not null default '{}',
  add column track_codes text[] not null default '{}';

update public.sources
set tier = case when kind in ('official_syllabus', 'official_bulletin', 'official_paper')
                then 'official_public'::public.content_tier
                else 'restricted'::public.content_tier end;
alter table public.sources alter column tier set not null;

-- A new source without a tier gets the default for its kind (official
-- documents: official_public; everything else: restricted). Only a rights
-- manager can choose or change a tier.
create or replace function private.guard_source_tier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  default_tier public.content_tier := case
    when new.kind in ('official_syllabus', 'official_bulletin', 'official_paper')
      then 'official_public'::public.content_tier
    else 'restricted'::public.content_tier end;
begin
  if tg_op = 'INSERT' and new.tier is null then
    new.tier := default_tier;
  end if;
  if (select auth.uid()) is not null
     and new.tier is distinct from (case when tg_op = 'INSERT' then default_tier else old.tier end)
     and not private.can_manage_rights() then
    raise exception 'Only a rights manager can set a source''s tier' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_source_tier() from public;
create trigger sources_guard_tier_insert before insert on public.sources
  for each row execute function private.guard_source_tier();
create trigger sources_guard_tier_update before update of tier on public.sources
  for each row execute function private.guard_source_tier();

-- Rights managers register sources too (content admins already can, via the
-- curriculum policies). Policies are permissive, so either role suffices.
create policy "Rights managers insert sources" on public.sources
  for insert to authenticated with check ((select private.can_manage_rights()));
create policy "Rights managers update sources" on public.sources
  for update to authenticated
  using ((select private.can_manage_rights())) with check ((select private.can_manage_rights()));

-- ---------------------------------------------------------------------------
-- 3. Licences: one row per grant of rights. A licence's terms never change
--    after it becomes active; a change is a new licence row. Only its status
--    (expired, withdrawn) and notes can be updated.
-- ---------------------------------------------------------------------------
create table public.licences (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  source_id uuid not null references public.sources (id) on delete restrict,
  basis public.licence_basis not null,
  status public.licence_status not null default 'draft',
  licence_name text not null check (char_length(licence_name) between 1 and 200),
  licence_url text check (licence_url is null or licence_url ~ '^https://'),
  licensor text not null check (char_length(licensor) between 1 and 200),
  permitted_uses public.content_use[] not null default '{}',
  conditions text[] not null default '{}',
  attribution text check (attribution is null or char_length(attribution) <= 1000),
  territory text not null default 'worldwide',
  starts_on date,
  expires_on date,
  -- Signed agreements live in a private store; the path and hash identify them.
  evidence_path text,
  evidence_sha256 text check (evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  decided_by uuid references auth.users (id) on delete set null default auth.uid(),
  decided_on date,
  -- AI training and third-party AI processing are never implied by ownership
  -- or by any other grant: the decision that allowed them is cited here.
  ai_decision_ref text check (ai_decision_ref is null or char_length(ai_decision_ref) between 1 and 300),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint licences_ai_uses_need_decision check (
    not (permitted_uses && '{ai_training,third_party_ai_processing}'::public.content_use[])
    or ai_decision_ref is not null
  ),
  constraint licences_dates check (expires_on is null or starts_on is null or expires_on >= starts_on),
  constraint licences_agreements_have_evidence check (
    basis not in ('publisher_agreement', 'contributor_agreement')
    or (evidence_path is not null and evidence_sha256 is not null)
  ),
  constraint licences_open_cite_terms check (
    basis not in ('open_licence', 'official_terms') or licence_url is not null
  ),
  constraint licences_active_is_decided check (status <> 'active' or decided_on is not null),
  constraint licences_refused_grant_nothing check (status <> 'refused' or permitted_uses = '{}')
);
create index licences_source_idx on public.licences (source_id, status);
create trigger licences_set_updated_at before update on public.licences
  for each row execute function private.set_updated_at();

create or replace function private.guard_licence_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' and (
       new.source_id, new.basis, new.licence_name, new.licence_url, new.licensor,
       new.permitted_uses, new.conditions, new.attribution, new.territory,
       new.starts_on, new.expires_on, new.evidence_path, new.evidence_sha256, new.ai_decision_ref
     ) is distinct from (
       old.source_id, old.basis, old.licence_name, old.licence_url, old.licensor,
       old.permitted_uses, old.conditions, old.attribution, old.territory,
       old.starts_on, old.expires_on, old.evidence_path, old.evidence_sha256, old.ai_decision_ref
     ) then
    raise exception 'A licence''s terms cannot change once decided; record a new licence'
      using errcode = '23514';
  end if;
  if old.status in ('expired', 'withdrawn', 'refused') and new.status is distinct from old.status then
    raise exception 'An expired, withdrawn or refused licence cannot be reactivated; record a new licence'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger licences_guard_terms before update on public.licences
  for each row execute function private.guard_licence_terms();

-- ---------------------------------------------------------------------------
-- 4. The permission check. Every gate below uses this one function.
-- ---------------------------------------------------------------------------
-- Ceiling per tier: the most a licence on a source of that tier can grant.
create or replace function public.tier_allows(t public.content_tier, u public.content_use)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case t
    when 'open' then true
    when 'licensed' then true
    when 'internal' then true
    when 'official_public' then u <> 'ai_training'
    when 'restricted' then u in ('store', 'model_evaluation')
    when 'synthetic' then u <> 'ai_training' and u <> 'external_share'
  end;
$$;

create or replace function public.source_permits(
  sid uuid, u public.content_use, on_date date default current_date
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.tier_allows(s.tier, u)
       and (
         s.tier = 'synthetic'
         or exists (
           select 1 from public.licences l
           where l.source_id = s.id
             and l.status = 'active'
             and u = any (l.permitted_uses)
             and (l.starts_on is null or l.starts_on <= on_date)
             and (l.expires_on is null or l.expires_on >= on_date)
         )
       )
    from public.sources s where s.id = sid
  ), false);
$$;
revoke all on function public.source_permits(uuid, public.content_use, date) from public, anon;
grant execute on function public.source_permits(uuid, public.content_use, date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Source documents (the files) and segments (what extraction produced)
-- ---------------------------------------------------------------------------
create table public.source_documents (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id) on delete restrict,
  -- Location in the private store (never a public URL).
  storage_path text not null check (char_length(storage_path) between 1 and 500 and storage_path !~ '^https?://'),
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text not null check (mime_type in ('application/pdf', 'text/plain', 'text/markdown')),
  size_bytes bigint not null check (size_bytes > 0),
  pages integer check (pages is null or pages > 0),
  extraction_status public.extraction_status not null default 'pending',
  -- Tool versions and settings used, so an extraction can be reproduced.
  extractor jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index source_documents_source_idx on public.source_documents (source_id);
create trigger source_documents_set_updated_at before update on public.source_documents
  for each row execute function private.set_updated_at();

create table public.source_segments (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.source_documents (id) on delete cascade,
  ordinal integer not null check (ordinal >= 0),
  kind public.segment_kind not null,
  content text not null check (char_length(content) between 1 and 50000),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  page_start integer check (page_start is null or page_start > 0),
  page_end integer check (page_end is null or page_end >= page_start),
  chapter_label text check (chapter_label is null or char_length(chapter_label) <= 300),
  chapter_id uuid references public.chapters (id) on delete set null,
  mapping public.mapping_status not null default 'unmapped',
  -- Question type, options, formulas, classifier evidence, OCR confidence.
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (document_id, ordinal),
  constraint source_segments_mapping_needs_chapter check (
    mapping in ('unmapped', 'rejected') or chapter_id is not null
  )
);
create index source_segments_document_idx on public.source_segments (document_id, kind);
create index source_segments_hash_idx on public.source_segments (content_hash);

-- A document can be stored only if its source permits storage.
create or replace function private.guard_document_store()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.source_permits(new.source_id, 'store') then
    raise exception 'The source of this document has no active licence that permits storing it'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_document_store() from public;
create trigger source_documents_guard_store before insert or update of source_id on public.source_documents
  for each row execute function private.guard_document_store();

-- ---------------------------------------------------------------------------
-- 6. Question bank gates
-- ---------------------------------------------------------------------------
alter table public.questions
  add column derived_from_segment_id uuid references public.source_segments (id) on delete restrict;
create index questions_derived_from_idx on public.questions (derived_from_segment_id)
  where derived_from_segment_id is not null;

-- Licensed and official questions must name their source.
alter table public.questions
  add constraint questions_third_party_needs_source
  check (origin not in ('licensed', 'official_exam') or source_id is not null) not valid;
alter table public.questions validate constraint questions_third_party_needs_source;

create or replace function private.guard_question_rights()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  seg_source uuid;
begin
  if new.derived_from_segment_id is not null
     and (tg_op = 'INSERT' or new.derived_from_segment_id is distinct from old.derived_from_segment_id) then
    select d.source_id into seg_source
    from public.source_segments s join public.source_documents d on d.id = s.document_id
    where s.id = new.derived_from_segment_id;
    if not public.source_permits(seg_source, 'derive_questions') then
      raise exception 'The source of this segment does not permit deriving questions from it'
        using errcode = '42501';
    end if;
  end if;
  if new.workflow_state = 'published'
     and (tg_op = 'INSERT' or old.workflow_state is distinct from 'published') then
    if new.source_id is not null and not public.source_permits(new.source_id, 'display') then
      raise exception 'The question''s source does not permit showing it to students'
        using errcode = '42501';
    end if;
    if new.derived_from_segment_id is not null then
      select d.source_id into seg_source
      from public.source_segments s join public.source_documents d on d.id = s.document_id
      where s.id = new.derived_from_segment_id;
      if not public.source_permits(seg_source, 'derive_questions') then
        raise exception 'The source this question was derived from no longer permits it'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_question_rights() from public;
create trigger questions_guard_rights before insert or update on public.questions
  for each row execute function private.guard_question_rights();

-- Retires published questions whose rights have lapsed (licence expired or
-- withdrawn). Run daily by a scheduled job; returns how many were retired.
create or replace function public.retire_questions_without_rights(on_date date default current_date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if (select auth.uid()) is not null and not (private.can_manage_rights() or private.can_manage_content()) then
    raise exception 'Only rights managers and content admins can run this' using errcode = '42501';
  end if;
  update public.questions q
  set workflow_state = 'retired', rights_status = 'expired'
  where q.workflow_state = 'published'
    and (
      (q.source_id is not null and not public.source_permits(q.source_id, 'display', on_date))
      or exists (
        select 1 from public.source_segments s join public.source_documents d on d.id = s.document_id
        where s.id = q.derived_from_segment_id
          and not public.source_permits(d.source_id, 'derive_questions', on_date)
      )
    );
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.retire_questions_without_rights(date) from public, anon;
grant execute on function public.retire_questions_without_rights(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. The only way downstream systems read segments for a purpose: retrieval
--    indexing, training exports and evaluation sets call this, and it
--    returns nothing the source does not permit for that use.
-- ---------------------------------------------------------------------------
-- via_external_ai: the caller will pass the rows to an external AI provider
-- (the default while EIE's models are hosted APIs). Then the source must
-- also permit third_party_ai_processing. Only code that runs the model on
-- EIE's own infrastructure may pass false.
create or replace function public.segments_for_use(
  u public.content_use, max_rows integer default 1000, via_external_ai boolean default true
)
returns table (
  segment_id uuid, source_code text, tier public.content_tier, kind public.segment_kind,
  content text, content_hash text, page_start integer, chapter_id uuid, attribution text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, src.code, src.tier, s.kind, s.content, s.content_hash, s.page_start, s.chapter_id,
         (select l.attribution from public.licences l
           where l.source_id = src.id and l.status = 'active' and u = any (l.permitted_uses)
           order by l.created_at desc limit 1)
  from public.source_segments s
  join public.source_documents d on d.id = s.document_id
  join public.sources src on src.id = d.source_id
  where u <> 'store'
    and public.source_permits(src.id, u)
    and (
      not via_external_ai
      or u not in ('ai_retrieval', 'model_evaluation', 'ai_training')
      or public.source_permits(src.id, 'third_party_ai_processing')
    )
  order by src.code, d.id, s.ordinal
  limit least(greatest(max_rows, 1), 10000);
$$;
revoke all on function public.segments_for_use(public.content_use, integer, boolean) from public, anon;
grant execute on function public.segments_for_use(public.content_use, integer, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. RLS. Students and visitors never read licences, documents or segments.
--    Rights managers own licences; content admins load documents.
-- ---------------------------------------------------------------------------
alter table public.licences enable row level security;
alter table public.source_documents enable row level security;
alter table public.source_segments enable row level security;
revoke all on table public.licences, public.source_documents, public.source_segments from anon, authenticated;
grant select, insert, update on table public.licences to authenticated;
grant select, insert, update, delete on table public.source_documents, public.source_segments to authenticated;

create policy "Staff read licences" on public.licences
  for select to authenticated using ((select private.can_read_sources()));
create policy "Rights managers add licences" on public.licences
  for insert to authenticated with check ((select private.can_manage_rights()));
create policy "Rights managers update licences" on public.licences
  for update to authenticated
  using ((select private.can_manage_rights())) with check ((select private.can_manage_rights()));
-- No delete policy: licences are a permanent record.

create policy "Staff read documents" on public.source_documents
  for select to authenticated using ((select private.can_read_sources()));
create policy "Content admins add documents" on public.source_documents
  for insert to authenticated with check ((select private.can_manage_content()));
create policy "Content admins update documents" on public.source_documents
  for update to authenticated
  using ((select private.can_manage_content())) with check ((select private.can_manage_content()));
create policy "Content admins delete documents" on public.source_documents
  for delete to authenticated using ((select private.can_manage_content()));

create policy "Staff read segments" on public.source_segments
  for select to authenticated using ((select private.can_read_sources()));
create policy "Content admins add segments" on public.source_segments
  for insert to authenticated with check ((select private.can_manage_content()));
create policy "Content admins update segments" on public.source_segments
  for update to authenticated
  using ((select private.can_manage_content())) with check ((select private.can_manage_content()));
create policy "Content admins delete segments" on public.source_segments
  for delete to authenticated using ((select private.can_manage_content()));

-- Every change by a signed-in person is audited.
create trigger licences_audit after insert or update or delete on public.licences
  for each row when (auth.uid() is not null) execute function private.audit_curriculum();
create trigger source_documents_audit after insert or update or delete on public.source_documents
  for each row when (auth.uid() is not null) execute function private.audit_curriculum();
-- Segments are bulk-inserted per document; the document row's audit entry
-- covers the load, so segment inserts are not logged one by one.
create trigger source_segments_audit after update or delete on public.source_segments
  for each row when (auth.uid() is not null) execute function private.audit_curriculum();
