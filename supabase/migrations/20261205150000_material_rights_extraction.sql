-- PF-4, second slice: the rights step and recorded extraction runs for
-- manually uploaded material (docs/architecture/PLATFORM_ARCHITECTURE.md §5
-- steps 3–5).
--
-- What this adds, and what it does not:
--   * A rights manager links a classified upload to a registered source.
--     The link is accepted only when an active, in-date licence row on that
--     source lists `store` and the source is not synthetic-tier
--     (private.intake_store_licensed). Without one the upload stays
--     `awaiting_rights`, which is a valid resting state: publicly accessible
--     never means reusable, and no licence row is created here.
--   * Extraction is recorded as an append-only run. A successful run stores
--     the file as a source_document of that source (the existing
--     guard_document_store rule applies) and its segments, with content
--     hashes computed here, not taken from the caller.
--   * Exact duplicates (same content hash in another stored document) are
--     counted at extraction and listed on read. Near duplicates come later.
--   * Segments of an uploaded document are fixed: their text, hash, order
--     and pages cannot be edited or deleted, and nothing can be added after
--     extraction. They are kept out of segments_for_use and cannot be used
--     to derive questions until the upload is `reviewed`, which no function
--     sets yet (two-person approval of exact hashes is the next slice).
--   * Nothing here writes to the Knowledge Layer (knowledge_entries).

-- ---------------------------------------------------------------------------
-- 1. Links from an upload to its source and stored document
-- ---------------------------------------------------------------------------
alter table public.material_uploads
  add column source_id uuid references public.sources (id) on delete restrict,
  add column document_id uuid unique references public.source_documents (id) on delete restrict,
  add column rights_recorded_by uuid references auth.users (id) on delete set null,
  add column rights_recorded_at timestamptz,
  add constraint material_uploads_document_needs_source check (document_id is null or source_id is not null);
create index material_uploads_source_idx on public.material_uploads (source_id);

-- The source and document of an upload are fixed once set.
create or replace function private.intake_link_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (old.source_id is not null and new.source_id is distinct from old.source_id)
     or (old.document_id is not null and new.document_id is distinct from old.document_id) then
    raise exception 'The source and stored document of an upload are fixed once recorded'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.intake_link_guard() from public;
create trigger material_uploads_link_guard
  before update of source_id, document_id on public.material_uploads
  for each row execute function private.intake_link_guard();

-- ---------------------------------------------------------------------------
-- 2. Extraction runs (append-only)
-- ---------------------------------------------------------------------------
create table public.material_extraction_runs (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.material_uploads (id) on delete restrict,
  run_number integer not null check (run_number >= 1),
  status public.extraction_status not null check (status <> 'pending'),
  -- Extractor name and version and the tools it used, so a run can be reproduced.
  extractor jsonb not null check (jsonb_typeof(extractor) = 'object'),
  page_count integer not null check (page_count >= 0),
  needs_ocr_pages integer[] not null default '{}',
  segment_count integer not null default 0 check (segment_count >= 0),
  exact_duplicate_count integer not null default 0 check (exact_duplicate_count >= 0),
  error text check (error is null or char_length(error) <= 500),
  run_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (upload_id, run_number),
  constraint material_extraction_runs_failed_has_no_segments check (
    status = 'extracted' or segment_count = 0
  )
);
create index material_extraction_runs_run_by_idx on public.material_extraction_runs (run_by);

create or replace function private.extraction_runs_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Deleting the person who ran it only clears run_by.
  if tg_op = 'UPDATE' and new.run_by is null
     and (to_jsonb(new) - 'run_by') = (to_jsonb(old) - 'run_by') then
    return new;
  end if;
  raise exception 'Extraction runs are append-only' using errcode = '42501';
end;
$$;
revoke all on function private.extraction_runs_append_only() from public;
create trigger material_extraction_runs_append_only
  before update or delete on public.material_extraction_runs
  for each row execute function private.extraction_runs_append_only();
create trigger material_extraction_runs_audit
  after insert on public.material_extraction_runs
  for each row execute function private.audit_exam_config();

alter table public.material_extraction_runs enable row level security;
revoke all on table public.material_extraction_runs from anon, authenticated;
-- No policies: read and written only through the functions below.

-- ---------------------------------------------------------------------------
-- 3. Segments of an uploaded document are fixed
-- ---------------------------------------------------------------------------
create or replace function private.document_is_intake(p_document uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.material_uploads where document_id = p_document);
$$;
revoke all on function private.document_is_intake(uuid) from public;

create or replace function private.guard_intake_segments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.document_is_intake(new.document_id) then
      raise exception 'Segments of an uploaded document come only from its extraction run'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if not private.document_is_intake(old.document_id) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Segments of an uploaded document cannot be deleted' using errcode = '42501';
  end if;
  -- Text, structure and extracted metadata (options, answers, formulas) are
  -- fixed. Only the chapter mapping (chapter_id, mapping) stays editable:
  -- mapping review is a later step.
  if (new.ordinal, new.kind, new.content, new.content_hash, new.page_start, new.page_end,
      new.chapter_label, new.metadata)
     is distinct from
     (old.ordinal, old.kind, old.content, old.content_hash, old.page_start, old.page_end,
      old.chapter_label, old.metadata) then
    raise exception 'The text of an uploaded document''s segment is fixed; a correction is a new version'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_intake_segments() from public;
create trigger source_segments_guard_intake
  before insert or update or delete on public.source_segments
  for each row execute function private.guard_intake_segments();

-- Approved for use only once the upload has been reviewed (never set yet).
create or replace function private.segment_usable(p_segment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.source_segments s
    join public.material_uploads u on u.document_id = s.document_id
    where s.id = p_segment and u.intake_status <> 'reviewed');
$$;
revoke all on function private.segment_usable(uuid) from public;
grant execute on function private.segment_usable(uuid) to authenticated, service_role;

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
    -- Segments of an uploaded document wait for its review (PF-4).
    and private.segment_usable(s.id)
  order by src.code, d.id, s.ordinal
  limit least(greatest(max_rows, 1), 10000);
$$;
revoke all on function public.segments_for_use(public.content_use, integer, boolean) from public, anon;
grant execute on function public.segments_for_use(public.content_use, integer, boolean) to authenticated, service_role;

create or replace function private.guard_question_intake_segment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.derived_from_segment_id is not null
     and (tg_op = 'INSERT' or new.derived_from_segment_id is distinct from old.derived_from_segment_id)
     and not private.segment_usable(new.derived_from_segment_id) then
    raise exception 'This segment comes from an uploaded document that has not been reviewed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_question_intake_segment() from public;
create trigger questions_guard_intake_segment before insert or update of derived_from_segment_id
  on public.questions
  for each row execute function private.guard_question_intake_segment();

-- ---------------------------------------------------------------------------
-- 4. Staff functions
-- ---------------------------------------------------------------------------
-- The rights test for uploaded material: an active, in-date licence row on
-- the source that lists `store`. Unlike source_permits(), a synthetic tier
-- is not enough: uploaded material is real material and needs a licence.
create or replace function private.intake_store_licensed(p_source uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sources s
    join public.licences l on l.source_id = s.id
    where s.id = p_source
      and s.tier <> 'synthetic'
      and l.status = 'active'
      and 'store' = any (l.permitted_uses)
      and (l.starts_on is null or l.starts_on <= current_date)
      and (l.expires_on is null or l.expires_on >= current_date))
    and public.source_permits(p_source, 'store');
$$;
revoke all on function private.intake_store_licensed(uuid) from public;
-- Sources a rights manager can link an upload to, with whether each one
-- currently permits storing material.
create or replace function public.admin_intake_sources()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_permission('rights.manage');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'code', s.code, 'title', s.title, 'publisher', s.publisher, 'tier', s.tier,
      'permits_store', private.intake_store_licensed(s.id)) order by s.code)
    from public.sources s), '[]'::jsonb);
end;
$$;

create or replace function public.record_material_rights(p_upload uuid, p_source uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
begin
  perform private.require_permission('rights.manage');
  select * into u from public.material_uploads where id = p_upload for update;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  if u.intake_status <> 'awaiting_rights' then
    raise exception 'Rights are recorded for a classified upload that is awaiting rights'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.sources where id = p_source) then
    raise exception 'Unknown source' using errcode = 'P0002';
  end if;
  if not private.intake_store_licensed(p_source) then
    raise exception 'That source has no active licence that permits storing material; the upload stays awaiting rights'
      using errcode = '42501';
  end if;
  update public.material_uploads
  set source_id = p_source, intake_status = 'rights_recorded',
      rights_recorded_by = (select auth.uid()), rights_recorded_at = now()
  where id = p_upload;
end;
$$;

-- Records one extraction run. p_segments is a JSON array of
--   {ordinal, kind, content, page_start, page_end, chapter_label, metadata}
-- in document order. Content hashes are computed here.
create or replace function public.record_material_extraction(
  p_upload uuid,
  p_status public.extraction_status,
  p_extractor jsonb,
  p_page_count integer,
  p_needs_ocr_pages integer[],
  p_segments jsonb,
  p_error text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
  next_run integer;
  doc uuid;
  n integer := 0;
  dups integer := 0;
begin
  -- Content admins only (uploads.classify and curriculum.manage): the
  -- segments become stored source text, which RLS lets only content admins
  -- write. Rights managers record rights but not extractions.
  perform private.require_permission('uploads.classify');
  if not private.has_permission('curriculum.manage') then
    raise exception 'Only a content admin can record an extraction' using errcode = '42501';
  end if;
  select * into u from public.material_uploads where id = p_upload for update;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  if u.intake_status <> 'rights_recorded' or u.source_id is null then
    raise exception 'Only an upload with rights recorded and not yet extracted can be extracted'
      using errcode = '22023';
  end if;
  if not private.intake_store_licensed(u.source_id) then
    raise exception 'That source no longer permits storing material' using errcode = '42501';
  end if;
  if p_status = 'pending' or p_status is null then
    raise exception 'A run ends extracted, needs_ocr or failed' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_extractor, 'null'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_segments, 'null'::jsonb)) <> 'array' then
    raise exception 'The extraction record is not valid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_segments) > 5000 then
    raise exception 'More than 5000 segments in one document' using errcode = '22023';
  end if;
  if p_status <> 'extracted' and jsonb_array_length(p_segments) > 0 then
    raise exception 'Only an extracted run stores segments' using errcode = '22023';
  end if;
  if p_status = 'extracted' and jsonb_array_length(p_segments) = 0 then
    raise exception 'An extracted run has at least one segment' using errcode = '22023';
  end if;

  select coalesce(max(run_number), 0) + 1 into next_run
  from public.material_extraction_runs where upload_id = p_upload;

  if p_status = 'extracted' then
    if exists (select 1 from public.source_documents where sha256 = u.sha256) then
      raise exception 'This file is already stored as a document; link to that record instead'
        using errcode = '23505';
    end if;
    insert into public.source_documents
      (source_id, storage_path, sha256, mime_type, size_bytes, pages, extraction_status, extractor)
    values
      (u.source_id, 'intake/' || u.storage_path, u.sha256, u.mime_type, u.size_bytes,
       nullif(p_page_count, 0), 'extracted', p_extractor)
    returning id into doc;

    insert into public.source_segments
      (document_id, ordinal, kind, content, content_hash, page_start, page_end, chapter_label, metadata)
    select doc, (e ->> 'ordinal')::integer, (e ->> 'kind')::public.segment_kind, e ->> 'content',
           encode(sha256(convert_to(e ->> 'content', 'UTF8')), 'hex'),
           (e ->> 'page_start')::integer, (e ->> 'page_end')::integer,
           nullif(e ->> 'chapter_label', ''),
           coalesce(case when jsonb_typeof(e -> 'metadata') = 'object' then e -> 'metadata' end, '{}'::jsonb)
    from jsonb_array_elements(p_segments) e;
    get diagnostics n = row_count;

    select count(*) into dups
    from public.source_segments s
    where s.document_id = doc
      and exists (select 1 from public.source_segments o
                  where o.content_hash = s.content_hash and o.document_id <> doc);

    -- Linked last: from here on no segment can be added, changed or removed.
    update public.material_uploads
    set document_id = doc, intake_status = 'extracted'
    where id = p_upload;
  end if;

  insert into public.material_extraction_runs
    (upload_id, run_number, status, extractor, page_count, needs_ocr_pages, segment_count,
     exact_duplicate_count, error)
  values
    (p_upload, next_run, p_status, p_extractor, greatest(coalesce(p_page_count, 0), 0),
     coalesce(p_needs_ocr_pages, '{}'), n, dups, left(nullif(btrim(p_error), ''), 500));

  return jsonb_build_object('run', next_run, 'segments', n, 'exact_duplicates', dups);
exception
  when check_violation or invalid_text_representation or not_null_violation
       or numeric_value_out_of_range or unique_violation then
    if sqlerrm like 'This file is already stored%' then raise; end if;
    raise exception 'The extraction record is not valid' using errcode = '22023';
end;
$$;

-- Segments of an uploaded document, with exact duplicates elsewhere.
create or replace function public.admin_material_segments(
  p_upload uuid, p_after integer default -1, p_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  doc uuid;
begin
  if not private.can_see_intake() then
    raise exception 'uploads permission required' using errcode = '42501';
  end if;
  select document_id into doc from public.material_uploads where id = p_upload;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'ordinal', s.ordinal, 'kind', s.kind, 'content', left(s.content, 2000),
      'truncated', char_length(s.content) > 2000, 'content_hash', s.content_hash,
      'page_start', s.page_start, 'page_end', s.page_end, 'chapter_label', s.chapter_label,
      'duplicates', coalesce((
        select jsonb_agg(jsonb_build_object(
          'source_code', src.code, 'document_id', o.document_id, 'ordinal', o.ordinal)
          order by src.code, o.ordinal)
        from (select * from public.source_segments o
              where o.content_hash = s.content_hash and o.document_id <> doc
              order by o.document_id, o.ordinal limit 5) o
        join public.source_documents d on d.id = o.document_id
        join public.sources src on src.id = d.source_id), '[]'::jsonb))
      order by s.ordinal)
    from (select * from public.source_segments
          where document_id = doc and ordinal > coalesce(p_after, -1)
          order by ordinal limit greatest(1, least(coalesce(p_limit, 100), 200))) s
  ), '[]'::jsonb);
end;
$$;

-- The upload summary gains its source, document and extraction runs.
create or replace function private.material_upload_json(u public.material_uploads)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id, 'original_filename', u.original_filename, 'sha256', u.sha256,
    'size_bytes', u.size_bytes, 'mime_type', u.mime_type, 'claimed_source', u.claimed_source,
    'publication_date', u.publication_date, 'claimed_licence', u.claimed_licence,
    'supersedes_id', u.supersedes_id, 'intake_status', u.intake_status,
    'status_reason', u.status_reason, 'created_at', u.created_at,
    'uploaded_by_me', u.uploaded_by = (select auth.uid()),
    'source', (select jsonb_build_object('id', s.id, 'code', s.code, 'title', s.title, 'tier', s.tier)
               from public.sources s where s.id = u.source_id),
    'rights_recorded_at', u.rights_recorded_at,
    'document_id', u.document_id,
    'classification', (
      select jsonb_build_object(
        'version', c.version, 'provenance', c.provenance, 'curriculum_kind', c.curriculum_kind,
        'material_type', c.material_type, 'track_codes', to_jsonb(c.track_codes),
        'class_levels', to_jsonb(c.class_levels), 'subject_codes', to_jsonb(c.subject_codes),
        'verification_evidence', c.verification_evidence, 'verified_against', c.verified_against,
        'notes', c.notes, 'created_at', c.created_at)
      from public.material_upload_classifications c
      where c.upload_id = u.id order by c.version desc limit 1),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'run_number', r.run_number, 'status', r.status, 'extractor', r.extractor,
        'page_count', r.page_count, 'needs_ocr_pages', to_jsonb(r.needs_ocr_pages),
        'segment_count', r.segment_count, 'exact_duplicate_count', r.exact_duplicate_count,
        'error', r.error, 'created_at', r.created_at) order by r.run_number desc)
      from public.material_extraction_runs r where r.upload_id = u.id), '[]'::jsonb));
$$;
revoke all on function private.material_upload_json(public.material_uploads) from public;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_intake_sources()',
    'public.record_material_rights(uuid, uuid)',
    'public.record_material_extraction(uuid, public.extraction_status, jsonb, integer, integer[], jsonb, text)',
    'public.admin_material_segments(uuid, integer, integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
