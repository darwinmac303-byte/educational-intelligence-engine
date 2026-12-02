-- Closes ways around the content-rights gates found in the stabilisation
-- review of ADR-026 (supabase/tests/database/08_rights_bypass.test.sql):
--   1. moving a stored document, or a segment, to a source with wider rights;
--   2. sending an active licence back to draft to rewrite its terms;
--   3. re-pointing a published question at a source that forbids display;
--   4. copying stored text into a question without naming its segment;
--   5. retrieval for a hosted model not requiring external_share (the export
--      tool already required it; the database now agrees).

-- 1. Provenance of stored content is fixed once recorded. ---------------------
create or replace function private.guard_content_provenance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Fields are read through to_jsonb so one function serves both tables.
  if tg_table_name = 'source_documents' then
    if (to_jsonb(new) ->> 'source_id', to_jsonb(new) ->> 'sha256')
       is distinct from (to_jsonb(old) ->> 'source_id', to_jsonb(old) ->> 'sha256') then
      raise exception 'A stored document''s source and hash cannot change; register a new document'
        using errcode = '42501';
    end if;
  elsif to_jsonb(new) ->> 'document_id' is distinct from to_jsonb(old) ->> 'document_id' then
    raise exception 'A segment cannot move to another document' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger source_documents_guard_store on public.source_documents;
create trigger source_documents_guard_store before insert on public.source_documents
  for each row execute function private.guard_document_store();
create trigger source_documents_guard_provenance before update on public.source_documents
  for each row execute function private.guard_content_provenance();
create trigger source_segments_guard_provenance before update on public.source_segments
  for each row execute function private.guard_content_provenance();

-- 2. A decided licence never returns to draft. -------------------------------
create or replace function private.guard_licence_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'A decided licence cannot return to draft; record a new licence'
      using errcode = '23514';
  end if;
  if old.status <> 'draft' and (
       new.source_id, new.basis, new.licence_name, new.licence_url, new.licensor,
       new.permitted_uses, new.conditions, new.attribution, new.territory,
       new.starts_on, new.expires_on, new.evidence_path, new.evidence_sha256
     ) is distinct from (
       old.source_id, old.basis, old.licence_name, old.licence_url, old.licensor,
       old.permitted_uses, old.conditions, old.attribution, old.territory,
       old.starts_on, old.expires_on, old.evidence_path, old.evidence_sha256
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

-- 3 and 4. Question rights: re-checked on every change to a published row's
-- provenance, and verbatim copies of stored text must name their segment.
create or replace function private.norm_text(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9]+', ' ', 'g'));
$$;

create or replace function private.guard_question_rights()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  seg_source uuid;
  copied uuid;
  stem_norm text;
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

  -- A stem that reproduces stored text (40+ normalised characters) is a copy.
  if new.derived_from_segment_id is null
     and (tg_op = 'INSERT' or new.stem is distinct from old.stem) then
    stem_norm := private.norm_text(new.stem);
    if char_length(stem_norm) >= 40 then
      select s.id into copied
      from public.source_segments s
      where strpos(private.norm_text(s.content), stem_norm) > 0
      limit 1;
      if copied is not null then
        raise exception 'This question reproduces stored source text (segment %); record it as derived from that segment', copied
          using errcode = '42501';
      end if;
    end if;
  end if;

  if new.workflow_state = 'published'
     and (tg_op = 'INSERT'
          or old.workflow_state is distinct from 'published'
          or new.source_id is distinct from old.source_id
          or new.derived_from_segment_id is distinct from old.derived_from_segment_id) then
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

-- 5. Retrieval for a hosted model sends the text to a third party. ------------
drop function public.segments_for_use(public.content_use, integer);
create function public.segments_for_use(
  u public.content_use, max_rows integer default 1000, self_hosted boolean default false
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
    and (u <> 'ai_retrieval' or self_hosted or public.source_permits(src.id, 'external_share'))
  order by src.code, d.id, s.ordinal
  limit least(greatest(max_rows, 1), 10000);
$$;
revoke all on function public.segments_for_use(public.content_use, integer, boolean) from public, anon;
grant execute on function public.segments_for_use(public.content_use, integer, boolean) to authenticated, service_role;
