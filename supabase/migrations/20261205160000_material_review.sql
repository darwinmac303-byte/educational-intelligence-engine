-- PF-4, third slice: two independent approvals of the exact extracted
-- version of an uploaded document (docs/architecture/PLATFORM_ARCHITECTURE.md
-- §5 step 6).
--
--   * The version hash covers every segment's order, kind, text hash and
--     extracted metadata. A reviewer approves the hash they saw; an approval
--     counts only while it still equals the current hash.
--   * The uploader does not count, and neither does any account listed as the
--     project owner's (private.owner_accounts, filled by the service role
--     only). One decision per person, append-only.
--   * Two counting approvals move the upload to `reviewed`; a rejection
--     closes it. A trigger refuses `reviewed` without two approvals for
--     every writer, the service role included.
--   * `reviewed` makes segments available for the uses their licence
--     permits (segments_for_use). It is not Knowledge Layer approval:
--     nothing here writes to knowledge_entries, and promotion stays blocked
--     on the owner's Knowledge Layer licence decision.

-- ---------------------------------------------------------------------------
-- 1. Accounts that belong to the project owner (never counted as reviewers)
-- ---------------------------------------------------------------------------
create table private.owner_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on table private.owner_accounts from public, anon, authenticated;

create or replace function private.is_owner_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.owner_accounts where user_id = p_user);
$$;
revoke all on function private.is_owner_account(uuid) from public;

-- ---------------------------------------------------------------------------
-- 2. The version hash of an uploaded document
-- ---------------------------------------------------------------------------
create or replace function private.intake_version_hash(p_document uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 then null else encode(sha256(convert_to(
    string_agg(s.ordinal::text || ':' || s.kind::text || ':' || s.content_hash || ':'
               || encode(sha256(convert_to(s.metadata::text, 'UTF8')), 'hex'), E'\n' order by s.ordinal),
    'UTF8')), 'hex') end
  from public.source_segments s where s.document_id = p_document;
$$;
revoke all on function private.intake_version_hash(uuid) from public;

-- ---------------------------------------------------------------------------
-- 3. Decisions
-- ---------------------------------------------------------------------------
create table public.material_upload_reviews (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.material_uploads (id) on delete restrict,
  version_hash text not null check (version_hash ~ '^[0-9a-f]{64}$'),
  decision public.review_decision not null check (decision in ('approve', 'reject')),
  -- What the reviewer checked, in their words.
  notes text not null check (char_length(notes) between 10 and 4000),
  reviewer uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
-- One decision per person per upload (a deleted reviewer's row keeps its place).
create unique index material_upload_reviews_one_each on public.material_upload_reviews (upload_id, reviewer)
  where reviewer is not null;
create index material_upload_reviews_reviewer_idx on public.material_upload_reviews (reviewer);

create or replace function private.upload_reviews_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.reviewer is null
     and (to_jsonb(new) - 'reviewer') = (to_jsonb(old) - 'reviewer') then
    return new;
  end if;
  raise exception 'Review decisions are append-only' using errcode = '42501';
end;
$$;
revoke all on function private.upload_reviews_append_only() from public;
create trigger material_upload_reviews_append_only
  before update or delete on public.material_upload_reviews
  for each row execute function private.upload_reviews_append_only();
create trigger material_upload_reviews_audit
  after insert on public.material_upload_reviews
  for each row execute function private.audit_exam_config();

alter table public.material_upload_reviews enable row level security;
revoke all on table public.material_upload_reviews from anon, authenticated;
-- No policies: read and written only through the functions below.

-- Approvals that count: for the current version, by someone other than the
-- uploader and not an owner account, from a reviewer whose account still
-- exists. Any rejection of the current version counts as none.
create or replace function private.counting_approvals(p_upload uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with u as (
    select m.id, m.uploaded_by, private.intake_version_hash(m.document_id) as h
    from public.material_uploads m where m.id = p_upload
  )
  select case
    when (select h from u) is null then 0
    when exists (select 1 from public.material_upload_reviews r, u
                 where r.upload_id = u.id and r.decision = 'reject' and r.version_hash = u.h) then 0
    else (select count(distinct r.reviewer)::int
          from public.material_upload_reviews r, u
          where r.upload_id = u.id and r.decision = 'approve' and r.version_hash = u.h
            and r.reviewer is not null
            and r.reviewer is distinct from u.uploaded_by
            and not private.is_owner_account(r.reviewer))
  end;
$$;
revoke all on function private.counting_approvals(uuid) from public;

-- `reviewed` only with two counting approvals, for every writer.
create or replace function private.guard_intake_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.intake_status = 'reviewed' and old.intake_status is distinct from 'reviewed'
     and private.counting_approvals(new.id) < 2 then
    raise exception 'An upload is reviewed only after two independent approvals of its current version'
      using errcode = '42501';
  end if;
  if new.intake_status in ('in_review', 'reviewed') and new.document_id is null then
    raise exception 'Only an extracted upload can be reviewed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_intake_reviewed() from public;
create trigger material_uploads_guard_reviewed
  before update of intake_status on public.material_uploads
  for each row execute function private.guard_intake_reviewed();

create or replace function public.review_material_upload(
  p_upload uuid,
  p_version_hash text,
  p_decision public.review_decision,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
  current_hash text;
  n integer;
begin
  perform private.require_permission('uploads.review');
  select * into u from public.material_uploads where id = p_upload for update;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  if u.intake_status not in ('extracted', 'in_review') then
    raise exception 'Only an extracted upload awaiting review can be reviewed' using errcode = '22023';
  end if;
  if p_decision not in ('approve', 'reject') then
    raise exception 'Approve or reject' using errcode = '22023';
  end if;
  if p_notes is null or char_length(btrim(p_notes)) < 10 then
    raise exception 'Say what you checked, in at least 10 characters' using errcode = '22023';
  end if;
  if coalesce(u.uploaded_by = (select auth.uid()), false) then
    raise exception 'The uploader cannot review their own upload' using errcode = '42501';
  end if;
  if private.is_owner_account((select auth.uid())) then
    raise exception 'The project owner is not one of the independent reviewers' using errcode = '42501';
  end if;
  current_hash := private.intake_version_hash(u.document_id);
  if current_hash is null or lower(coalesce(p_version_hash, '')) <> current_hash then
    raise exception 'The document changed since you opened it; reload and review the current version'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.material_upload_reviews
             where upload_id = p_upload and reviewer = (select auth.uid())) then
    raise exception 'You have already recorded a decision on this upload' using errcode = '42501';
  end if;

  insert into public.material_upload_reviews (upload_id, version_hash, decision, notes)
  values (p_upload, current_hash, p_decision, btrim(p_notes));

  if p_decision = 'reject' then
    update public.material_uploads
    set intake_status = 'rejected', status_reason = left('Rejected in review: ' || btrim(p_notes), 1000)
    where id = p_upload;
    return jsonb_build_object('status', 'rejected', 'approvals', 0);
  end if;
  n := private.counting_approvals(p_upload);
  update public.material_uploads
  set intake_status = case when n >= 2 then 'reviewed'::public.intake_status
                           else 'in_review'::public.intake_status end
  where id = p_upload;
  return jsonb_build_object('status', case when n >= 2 then 'reviewed' else 'in_review' end,
                            'approvals', n);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The detail view gains the review state
-- ---------------------------------------------------------------------------
create or replace function public.admin_material_upload(p_upload uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u public.material_uploads;
  h text;
begin
  if not private.can_see_intake() then
    raise exception 'uploads permission required' using errcode = '42501';
  end if;
  select * into u from public.material_uploads where id = p_upload;
  if not found then raise exception 'Unknown upload' using errcode = 'P0002'; end if;
  h := private.intake_version_hash(u.document_id);
  return private.material_upload_json(u) || jsonb_build_object(
    'storage_path', u.storage_path,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'version', c.version, 'provenance', c.provenance, 'curriculum_kind', c.curriculum_kind,
        'material_type', c.material_type, 'track_codes', to_jsonb(c.track_codes),
        'class_levels', to_jsonb(c.class_levels), 'subject_codes', to_jsonb(c.subject_codes),
        'verification_evidence', c.verification_evidence, 'verified_against', c.verified_against,
        'notes', c.notes, 'created_at', c.created_at) order by c.version desc)
      from public.material_upload_classifications c where c.upload_id = u.id), '[]'::jsonb),
    'review', jsonb_build_object(
      'version_hash', h,
      'segment_count', (select count(*) from public.source_segments where document_id = u.document_id),
      'counting_approvals', private.counting_approvals(u.id),
      'decided_by_me', exists (select 1 from public.material_upload_reviews r
                               where r.upload_id = u.id and r.reviewer = (select auth.uid())),
      'decisions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'decision', r.decision, 'notes', r.notes, 'created_at', r.created_at,
          'current_version', r.version_hash = h,
          'by_me', r.reviewer = (select auth.uid())) order by r.created_at)
        from public.material_upload_reviews r where r.upload_id = u.id), '[]'::jsonb)));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.review_material_upload(uuid, text, public.review_decision, text)',
    'public.admin_material_upload(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
