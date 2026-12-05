-- PF-4 (first slice): manual material intake. Staff upload documents into a
-- private bucket; each upload is recorded with its hash, provenance class and
-- a versioned classification history. Owner rules (2026-12-05):
--   * uploading never approves anything and never touches the Knowledge
--     Layer: there is no intake status meaning "in the Knowledge Layer";
--   * publicly accessible does not mean reusable: rights come later, from a
--     rights manager, and "awaiting rights" is a valid resting state;
--   * "verified third-party" needs a stated item-by-item comparison;
--   * CBSE curriculum requirements, NCERT materials and IIT Foundation
--     programmes are distinct kinds and never treated as one another.
-- Rights, extraction, duplicates and review are later slices.
-- Design: docs/architecture/PLATFORM_ARCHITECTURE.md §3.4 B and §5.

-- ---------------------------------------------------------------------------
-- 1. Private bucket
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('intake', 'intake', false, 52428800, array['application/pdf', 'text/plain', 'text/markdown'])
on conflict (id) do nothing;

-- Who may see intake material at all.
create or replace function private.can_see_intake()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('uploads.create')
      or private.has_permission('uploads.classify')
      or private.has_permission('uploads.review')
      or private.has_permission('rights.manage');
$$;
revoke all on function private.can_see_intake() from public;
grant execute on function private.can_see_intake() to authenticated, service_role;

-- Files are added by uploaders and read (signed URLs) by intake staff. There
-- is no update or delete policy: a file, once stored, is never replaced.
-- Names are "<sha256>/<uuid>": the server checks that the prefix is the hash
-- of the stored bytes before it records the file.
create policy "Uploaders add intake files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'intake'
    and name ~ '^[0-9a-f]{64}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and private.has_permission('uploads.create')
  );
create policy "Intake staff read intake files" on storage.objects
  for select to authenticated
  using (bucket_id = 'intake' and private.can_see_intake());

-- ---------------------------------------------------------------------------
-- 2. Types
-- ---------------------------------------------------------------------------
create type public.provenance_class as enum (
  'official', 'third_party_verified', 'third_party_unverified', 'owner_supplied_pending'
);
-- No value means "approved" or "in the Knowledge Layer" (owner rule).
create type public.intake_status as enum (
  'uploaded', 'awaiting_rights', 'rights_recorded', 'extracted', 'in_review', 'reviewed',
  'rejected', 'withdrawn'
);
create type public.curriculum_kind as enum (
  'cbse_requirement', 'ncert_material', 'iit_foundation', 'exam_document', 'coaching_material',
  'other'
);

-- ---------------------------------------------------------------------------
-- 3. Uploads and their classification history
-- ---------------------------------------------------------------------------
create table public.material_uploads (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique
    check (storage_path ~ '^[0-9a-f]{64}/[0-9a-f-]{36}$' and split_part(storage_path, '/', 1) = sha256),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  mime_type text not null check (mime_type in ('application/pdf', 'text/plain', 'text/markdown')),
  original_filename text not null
    check (char_length(original_filename) between 1 and 255 and original_filename !~ '[/\\\x00]'),
  claimed_source text not null check (char_length(claimed_source) between 1 and 500),
  publication_date date,
  claimed_licence text check (claimed_licence is null or char_length(claimed_licence) <= 2000),
  -- A new edition of the same work: a new upload that points at the old one.
  supersedes_id uuid references public.material_uploads (id) on delete restrict,
  intake_status public.intake_status not null default 'uploaded',
  status_reason text check (status_reason is null or char_length(status_reason) <= 1000),
  uploaded_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One open record per file; a withdrawn or rejected one does not block a
-- corrected re-upload of the same bytes.
create unique index material_uploads_open_sha_idx on public.material_uploads (sha256)
  where intake_status not in ('withdrawn', 'rejected');
create index material_uploads_status_idx on public.material_uploads (intake_status, created_at desc);
create index material_uploads_supersedes_idx on public.material_uploads (supersedes_id);
create index material_uploads_uploaded_by_idx on public.material_uploads (uploaded_by);
create trigger material_uploads_set_updated_at before update on public.material_uploads
  for each row execute function private.set_updated_at();

create table public.material_upload_classifications (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.material_uploads (id) on delete restrict,
  version integer not null check (version >= 1),
  provenance public.provenance_class not null,
  curriculum_kind public.curriculum_kind not null,
  material_type public.material_type not null,
  track_codes text[] not null default '{}',
  class_levels text[] not null default '{}'
    check (class_levels <@ array['6', '7', '8', '9', '10', '11', '12', 'dropper']),
  subject_codes text[] not null default '{}',
  -- Required for third_party_verified: what was compared, item by item, with
  -- which official registry file, and the scope it covers.
  verification_evidence text check (verification_evidence is null or char_length(verification_evidence) <= 4000),
  -- The official document it was compared with: an exam source registry id
  -- (content/registry/exam_sources.yaml) or another upload recorded as official.
  verified_against text check (verified_against is null or char_length(verified_against) between 3 and 200),
  notes text check (notes is null or char_length(notes) <= 2000),
  classified_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (upload_id, version),
  constraint material_classification_verified_needs_evidence check (
    provenance <> 'third_party_verified'
    or (char_length(btrim(coalesce(verification_evidence, ''))) >= 40 and verified_against is not null)
  )
);
create index material_upload_classifications_by_idx on public.material_upload_classifications (classified_by);

alter table public.material_uploads enable row level security;
alter table public.material_upload_classifications enable row level security;
revoke all on table public.material_uploads, public.material_upload_classifications
  from anon, authenticated;
-- No client policies: staff go through the functions below.

-- History is append-only.
create or replace function private.classification_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Deleting an account nulls classified_by (on delete set null); that is
  -- the only change history accepts.
  if tg_op = 'UPDATE' and new.classified_by is null
     and (to_jsonb(new) - 'classified_by') = (to_jsonb(old) - 'classified_by') then
    return new;
  end if;
  raise exception 'Classification history is append-only' using errcode = '42501';
end;
$$;
revoke all on function private.classification_append_only() from public;
create trigger material_upload_classifications_append_only
  before update or delete on public.material_upload_classifications
  for each row execute function private.classification_append_only();

-- Status moves only forward along the documented path in this slice.
create or replace function private.intake_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sha256 <> old.sha256 or new.storage_path <> old.storage_path
     or new.size_bytes <> old.size_bytes or new.mime_type <> old.mime_type then
    raise exception 'The stored file of an upload is fixed; upload a new version instead'
      using errcode = '42501';
  end if;
  if old.intake_status in ('rejected', 'withdrawn') and new.intake_status <> old.intake_status then
    raise exception 'A withdrawn or rejected upload stays closed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.intake_status_guard() from public;
create trigger material_uploads_status_guard
  before update on public.material_uploads
  for each row execute function private.intake_status_guard();

-- Audited for every writer, the service role included.
create trigger material_uploads_audit
  after insert or update or delete on public.material_uploads
  for each row execute function private.audit_exam_config();
create trigger material_upload_classifications_audit
  after insert on public.material_upload_classifications
  for each row execute function private.audit_exam_config();

-- ---------------------------------------------------------------------------
-- 4. Staff functions
-- ---------------------------------------------------------------------------
create or replace function public.material_upload_by_sha(p_sha256 text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_permission('uploads.create');
  return (select id from public.material_uploads
          where sha256 = lower(p_sha256) and intake_status not in ('withdrawn', 'rejected'));
end;
$$;

-- Records a file the caller has just put in the intake bucket. The object
-- must exist, belong to the caller and have the stated size.
create or replace function public.register_material_upload(
  p_storage_path text,
  p_sha256 text,
  p_size_bytes bigint,
  p_mime_type text,
  p_original_filename text,
  p_provenance public.provenance_class,
  p_claimed_source text,
  p_publication_date date default null,
  p_claimed_licence text default null,
  p_supersedes uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform private.require_permission('uploads.create');
  if p_provenance = 'third_party_verified' then
    raise exception 'A file is classified as verified third-party only after an item-by-item comparison; register it as unverified'
      using errcode = '22023';
  end if;
  if p_publication_date > current_date + 1 then
    raise exception 'The publication date is in the future' using errcode = '22023';
  end if;
  if split_part(p_storage_path, '/', 1) <> lower(p_sha256) then
    raise exception 'The stored name does not match the file hash' using errcode = '22023';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'intake' and o.name = p_storage_path
      and o.owner_id = (select auth.uid())::text
      and (o.metadata ->> 'size')::bigint = p_size_bytes
  ) then
    raise exception 'The uploaded file was not found in the intake store' using errcode = '22023';
  end if;
  if p_supersedes is not null and not exists (select 1 from public.material_uploads where id = p_supersedes) then
    raise exception 'The upload it replaces does not exist' using errcode = '22023';
  end if;
  insert into public.material_uploads
    (storage_path, sha256, size_bytes, mime_type, original_filename, claimed_source,
     publication_date, claimed_licence, supersedes_id)
  values
    (p_storage_path, lower(p_sha256), p_size_bytes, p_mime_type, btrim(p_original_filename),
     btrim(p_claimed_source), p_publication_date, nullif(btrim(p_claimed_licence), ''), p_supersedes)
  returning id into new_id;
  insert into public.material_upload_classifications
    (upload_id, version, provenance, curriculum_kind, material_type)
  values (new_id, 1, p_provenance, 'other', 'other');
  return new_id;
exception
  when check_violation then
    raise exception 'The file details are not valid' using errcode = '22023';
end;
$$;

-- A new classification version. Moves an `uploaded` file to `awaiting_rights`:
-- rights are recorded by a rights manager in a later step.
create or replace function public.classify_material_upload(
  p_upload uuid,
  p_provenance public.provenance_class,
  p_curriculum_kind public.curriculum_kind,
  p_material_type public.material_type,
  p_track_codes text[],
  p_class_levels text[],
  p_subject_codes text[],
  p_verification_evidence text,
  p_verified_against text,
  p_notes text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
  next_version integer;
  bad text;
begin
  perform private.require_permission('uploads.classify');
  select * into u from public.material_uploads where id = p_upload for update;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  if u.intake_status in ('rejected', 'withdrawn') then
    raise exception 'A withdrawn or rejected upload cannot be classified' using errcode = '42501';
  end if;
  select string_agg(c, ', ') into bad from unnest(coalesce(p_track_codes, '{}')) c
  where not exists (select 1 from public.exam_tracks t where t.code = c);
  if bad is not null then raise exception 'Unknown exam tracks: %', bad using errcode = '22023'; end if;
  select string_agg(c, ', ') into bad from unnest(coalesce(p_subject_codes, '{}')) c
  where not exists (select 1 from public.subjects s where s.code = c);
  if bad is not null then raise exception 'Unknown subjects: %', bad using errcode = '22023'; end if;
  if p_provenance = 'third_party_verified' then
    if char_length(btrim(coalesce(p_verification_evidence, ''))) < 40
       or char_length(btrim(coalesce(p_verified_against, ''))) < 3 then
      raise exception 'Verified third-party needs the item-by-item comparison written out and the official document it was compared with'
        using errcode = '22023';
    end if;
    if u.uploaded_by is not distinct from (select auth.uid()) then
      raise exception 'Someone other than the uploader must record a verified third-party comparison'
        using errcode = '42501';
    end if;
  end if;
  select coalesce(max(version), 0) + 1 into next_version
  from public.material_upload_classifications where upload_id = p_upload;
  insert into public.material_upload_classifications
    (upload_id, version, provenance, curriculum_kind, material_type, track_codes, class_levels,
     subject_codes, verification_evidence, verified_against, notes)
  values
    (p_upload, next_version, p_provenance, p_curriculum_kind, p_material_type,
     coalesce(p_track_codes, '{}'), coalesce(p_class_levels, '{}'), coalesce(p_subject_codes, '{}'),
     nullif(btrim(p_verification_evidence), ''), nullif(btrim(p_verified_against), ''),
     nullif(btrim(p_notes), ''));
  if u.intake_status = 'uploaded' then
    update public.material_uploads set intake_status = 'awaiting_rights' where id = p_upload;
  end if;
  return next_version;
exception
  when check_violation then
    raise exception 'The classification is not valid' using errcode = '22023';
end;
$$;

-- Closes an upload. The uploader may withdraw their own; reviewers reject.
create or replace function public.close_material_upload(
  p_upload uuid,
  p_status public.intake_status,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
begin
  if not private.can_see_intake() then
    raise exception 'uploads permission required' using errcode = '42501';
  end if;
  if p_status not in ('withdrawn', 'rejected') then
    raise exception 'Only withdraw or reject here' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 10 then
    raise exception 'Give a reason of at least 10 characters' using errcode = '22023';
  end if;
  select * into u from public.material_uploads where id = p_upload for update;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  if p_status = 'withdrawn' and not (coalesce(u.uploaded_by = (select auth.uid()), false)
                                    or private.has_permission('uploads.classify')) then
    raise exception 'Only the uploader or a classifier can withdraw an upload' using errcode = '42501';
  end if;
  if p_status = 'rejected' and not private.has_permission('uploads.review') then
    raise exception 'Only a reviewer can reject an upload' using errcode = '42501';
  end if;
  update public.material_uploads
  set intake_status = p_status, status_reason = btrim(p_reason)
  where id = p_upload;
end;
$$;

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
    'classification', (
      select jsonb_build_object(
        'version', c.version, 'provenance', c.provenance, 'curriculum_kind', c.curriculum_kind,
        'material_type', c.material_type, 'track_codes', to_jsonb(c.track_codes),
        'class_levels', to_jsonb(c.class_levels), 'subject_codes', to_jsonb(c.subject_codes),
        'verification_evidence', c.verification_evidence, 'verified_against', c.verified_against,
        'notes', c.notes, 'created_at', c.created_at)
      from public.material_upload_classifications c
      where c.upload_id = u.id order by c.version desc limit 1));
$$;
revoke all on function private.material_upload_json(public.material_uploads) from public;

create or replace function public.admin_material_uploads(p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_see_intake() then
    raise exception 'uploads permission required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(private.material_upload_json(u) order by u.created_at desc)
    from (select * from public.material_uploads
          where p_before is null or created_at < p_before
          order by created_at desc
          limit greatest(1, least(coalesce(p_limit, 50), 200))) u
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_material_upload(p_upload uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
begin
  if not private.can_see_intake() then
    raise exception 'uploads permission required' using errcode = '42501';
  end if;
  select * into u from public.material_uploads where id = p_upload;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  return private.material_upload_json(u) || jsonb_build_object(
    'storage_path', u.storage_path,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'version', c.version, 'provenance', c.provenance, 'curriculum_kind', c.curriculum_kind,
        'material_type', c.material_type, 'track_codes', to_jsonb(c.track_codes),
        'class_levels', to_jsonb(c.class_levels), 'subject_codes', to_jsonb(c.subject_codes),
        'verification_evidence', c.verification_evidence, 'verified_against', c.verified_against,
        'notes', c.notes, 'created_at', c.created_at) order by c.version desc)
      from public.material_upload_classifications c where c.upload_id = u.id), '[]'::jsonb));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.material_upload_by_sha(text)',
    'public.register_material_upload(text, text, bigint, text, text, public.provenance_class, text, date, text, uuid)',
    'public.classify_material_upload(uuid, public.provenance_class, public.curriculum_kind, public.material_type, text[], text[], text[], text, text, text)',
    'public.close_material_upload(uuid, public.intake_status, text)',
    'public.admin_material_uploads(integer, timestamptz)',
    'public.admin_material_upload(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
