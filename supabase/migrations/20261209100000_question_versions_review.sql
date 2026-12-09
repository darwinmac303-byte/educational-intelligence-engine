-- PF-5, second slice: saved question versions and a review queue whose
-- approvals are bound to the exact version reviewed
-- (docs/architecture/PLATFORM_ARCHITECTURE.md §6.1 PF-5; closes the
-- "approvals not bound to a version" gap in
-- docs/security/REAL_USER_SECURITY_REVIEW.md §6).
--
--   * A question's version hash is the sha256 of a canonical snapshot of
--     everything a student would see or be marked against: type, stem,
--     source links, options, answer key, explanations with their reference
--     solutions, track placements and topics.
--   * Content can change only while the question is a draft, failed
--     validation, was returned for changes or was reopened. Under review,
--     approved or published it is fixed for every writer.
--   * Everyone who changes content is recorded (private.question_editors).
--     The author, every editor, whoever sent it to review and any account
--     listed as the project owner's never count as reviewers; nor does
--     anyone who no longer holds questions.review.
--   * A decision names the version hash its reviewer saw. Approvals count
--     only while that hash is still current; a request for changes on the
--     current version, or any rejection, counts as none.
--   * `approved` and `published` both need the counting approvals (two for
--     AI-generated items, one otherwise, as before), for every signed-in
--     writer. Decisions are written only through review_question.
--   * Saving a draft records an append-only version with its snapshot, so
--     what was reviewed can be read back later.
--
-- Not changed here: writes without a signed-in user (seeds, the service
-- role) still skip the publication check; that gap stays listed in the
-- security review until it is closed before real users.

-- ---------------------------------------------------------------------------
-- 1. Snapshot and version hash
-- ---------------------------------------------------------------------------
create or replace function private.question_snapshot(p_question uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'type', q.type,
    'stem', q.stem,
    'source_id', q.source_id,
    'derived_from_segment_id', q.derived_from_segment_id,
    'official_exam_ref', q.official_exam_ref,
    'options', coalesce((select jsonb_agg(jsonb_build_object('label', o.label, 'body', o.body)
                                          order by o.label)
                         from public.question_options o where o.question_id = q.id), '[]'::jsonb),
    'key', (select a.key from public.question_answers a where a.question_id = q.id),
    'explanations', coalesce((select jsonb_agg(jsonb_build_object(
                                'body', e.body, 'method_label', e.method_label,
                                'reference_solution', e.reference_solution)
                                order by e.created_at, e.id)
                              from public.explanations e where e.question_id = q.id), '[]'::jsonb),
    'tracks', coalesce((select jsonb_agg(jsonb_build_object('track', t.code, 'difficulty', m.difficulty)
                                         order by t.code)
                        from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
                        where m.question_id = q.id), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(jsonb_build_object('topic', tp.code, 'primary', qt.is_primary)
                                         order by tp.code)
                        from public.question_topics qt join public.topics tp on tp.id = qt.topic_id
                        where qt.question_id = q.id), '[]'::jsonb))
  from public.questions q where q.id = p_question;
$$;
revoke all on function private.question_snapshot(uuid) from public;

create or replace function private.question_version_hash(p_question uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(s::text, 'UTF8')), 'hex')
  from private.question_snapshot(p_question) s where s is not null;
$$;
revoke all on function private.question_version_hash(uuid) from public;

create or replace function private.question_editable(p_state public.workflow_state)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_state in ('draft', 'validation_failed', 'changes_requested', 'reopened');
$$;
revoke all on function private.question_editable(public.workflow_state) from public;

-- ---------------------------------------------------------------------------
-- 2. Who changed a question's content; content fixed outside editable states
-- ---------------------------------------------------------------------------
alter table public.questions
  add column review_requested_at timestamptz,
  add column review_requested_by uuid references auth.users (id) on delete set null;

create table private.question_editors (
  question_id uuid not null references public.questions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  first_edit_at timestamptz not null default now(),
  primary key (question_id, user_id)
);
revoke all on table private.question_editors from public, anon, authenticated;

-- Whether a row change touches content (state, rights, verification and
-- bookkeeping columns are not content).
create or replace function private.question_content_changed(p_table text, p_old jsonb, p_new jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'questions' then
      (select jsonb_object_agg(k, p_old -> k) from unnest(array[
        'code', 'type', 'stem', 'origin', 'source_id', 'derived_from_segment_id',
        'official_exam_ref', 'generation_record', 'content_hash']) k)
      is distinct from
      (select jsonb_object_agg(k, p_new -> k) from unnest(array[
        'code', 'type', 'stem', 'origin', 'source_id', 'derived_from_segment_id',
        'official_exam_ref', 'generation_record', 'content_hash']) k)
    when 'question_answers' then
      (p_old - 'verification' - 'verification_detail' - 'verified_at' - 'updated_at')
      is distinct from (p_new - 'verification' - 'verification_detail' - 'verified_at' - 'updated_at')
    when 'explanations' then
      (p_old - 'workflow_state' - 'updated_at' - 'created_by')
      is distinct from (p_new - 'workflow_state' - 'updated_at' - 'created_by')
    else p_old is distinct from p_new
  end;
$$;
revoke all on function private.question_content_changed(text, jsonb, jsonb) from public;

create or replace function private.guard_question_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  qid uuid;
  st public.workflow_state;
  me uuid := (select auth.uid());
begin
  -- Fields are read through jsonb: the six tables have different columns.
  if tg_table_name = 'questions' then
    qid := (coalesce(to_jsonb(new), to_jsonb(old)) ->> 'id')::uuid;
  else
    qid := (coalesce(to_jsonb(new), to_jsonb(old)) ->> 'question_id')::uuid;
  end if;
  if tg_op = 'UPDATE' then
    if not private.question_content_changed(tg_table_name, to_jsonb(old), to_jsonb(new)) then
      return null;
    end if;
    if tg_table_name <> 'questions'
       and (to_jsonb(new) ->> 'question_id') is distinct from (to_jsonb(old) ->> 'question_id') then
      raise exception 'A question''s parts cannot move to another question' using errcode = '42501';
    end if;
  end if;
  if tg_table_name = 'questions' then
    -- A new question has no review yet (the publication check covers its state).
    if tg_op = 'INSERT' then st := 'draft'; else st := old.workflow_state; end if;
  else
    select workflow_state into st from public.questions where id = qid;
    -- The question itself was deleted (a cascade): nothing left to guard.
    if not found then return null; end if;
  end if;
  if not private.question_editable(st) then
    raise exception 'A question that is % cannot be edited; return it for changes first', st
      using errcode = '42501';
  end if;
  if me is not null and exists (select 1 from public.questions where id = qid) then
    insert into private.question_editors (question_id, user_id) values (qid, me)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke all on function private.guard_question_content() from public;

do $$
declare
  t text;
begin
  foreach t in array array[
    'questions', 'question_options', 'question_answers', 'explanations',
    'question_topics', 'question_track_map'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.guard_question_content()',
      t || '_guard_content', t);
  end loop;
end;
$$;

-- Who may not count as a reviewer of this question, and why (null: may).
create or replace function private.question_reviewer_conflict(p_question uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_user is null then 'signed_out'
    when q.created_by = p_user then 'author'
    when exists (select 1 from private.question_editors e
                 where e.question_id = q.id and e.user_id = p_user) then 'editor'
    when q.review_requested_by = p_user then 'requester'
    when private.is_owner_account(p_user) then 'owner'
  end
  from public.questions q where q.id = p_question;
$$;
revoke all on function private.question_reviewer_conflict(uuid, uuid) from public;

-- ---------------------------------------------------------------------------
-- 3. Saved versions (append-only)
-- ---------------------------------------------------------------------------
create table public.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  version integer not null check (version >= 1),
  version_hash text not null check (version_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  note text not null check (char_length(note) between 3 and 1000),
  saved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (question_id, version)
);
create index question_versions_saved_by_idx on public.question_versions (saved_by);

create or replace function private.question_history_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  qid uuid := old.question_id;
begin
  if tg_op = 'UPDATE' then
    -- Only clearing a deleted account's id.
    if tg_table_name = 'question_versions' and new.saved_by is null
       and (to_jsonb(new) - 'saved_by') = (to_jsonb(old) - 'saved_by') then
      return new;
    end if;
  elsif not exists (select 1 from public.questions where id = qid) then
    -- Deleting the question deletes its history (a cascade).
    return old;
  end if;
  raise exception 'Question versions and review decisions are append-only' using errcode = '42501';
end;
$$;
revoke all on function private.question_history_append_only() from public;
create trigger question_versions_append_only before update or delete on public.question_versions
  for each row execute function private.question_history_append_only();
create trigger question_versions_audit after insert on public.question_versions
  for each row execute function private.audit_exam_config();

alter table public.question_versions enable row level security;
revoke all on table public.question_versions from anon, authenticated, service_role;
-- No policies and no grants: written by save_question_draft, read through admin_question.

-- Records the current content as a version, unless that exact version is
-- already the latest one recorded.
create or replace function private.record_question_version(
  p_question uuid, p_version integer, p_note text, p_saved_by uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  h text := private.question_version_hash(p_question);
begin
  if exists (select 1 from public.question_versions
             where question_id = p_question and version = p_version) then
    return h;
  end if;
  insert into public.question_versions (question_id, version, version_hash, snapshot, note, saved_by)
  values (p_question, p_version, h, private.question_snapshot(p_question), p_note, p_saved_by);
  return h;
end;
$$;
revoke all on function private.record_question_version(uuid, integer, text, uuid) from public;

-- ---------------------------------------------------------------------------
-- 4. Review decisions bound to a version
-- ---------------------------------------------------------------------------
alter table public.question_reviews
  add column version_hash text check (version_hash is null or version_hash ~ '^[0-9a-f]{64}$'),
  add column question_version integer;
alter table public.question_reviews drop constraint question_reviews_question_id_reviewer_key;
-- One decision per person per version (earlier rows have no hash and never count).
create unique index question_reviews_one_each
  on public.question_reviews (question_id, reviewer, version_hash);
create index question_reviews_reviewer_idx on public.question_reviews (reviewer);

drop policy "Content staff record their own review" on public.question_reviews;
revoke insert on table public.question_reviews from authenticated;
revoke all on table public.question_reviews from service_role;
grant select on table public.question_reviews to service_role;

create trigger question_reviews_append_only before update or delete on public.question_reviews
  for each row execute function private.question_history_append_only();

create or replace function private.guard_question_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
  me uuid := (select auth.uid());
  conflict text;
begin
  if me is null then
    raise exception 'A review decision is recorded by a signed-in reviewer' using errcode = '42501';
  end if;
  new.reviewer := me;
  if not private.has_permission('questions.review') then
    raise exception 'questions.review permission required' using errcode = '42501';
  end if;
  select * into q from public.questions where id = new.question_id;
  if not found or q.workflow_state <> 'in_review' then
    raise exception 'Only a question in review can be reviewed' using errcode = '22023';
  end if;
  conflict := private.question_reviewer_conflict(q.id, me);
  if conflict is not null then
    raise exception '%', case conflict
      when 'author' then 'The author cannot review their own question'
      when 'editor' then 'Someone who edited this question cannot review it'
      when 'requester' then 'Whoever sent the question to review cannot review it'
      else 'The project owner is not one of the independent reviewers' end
      using errcode = '42501';
  end if;
  if new.version_hash is distinct from private.question_version_hash(q.id) then
    raise exception 'The question changed since you opened it; reload and review the current version'
      using errcode = '22023';
  end if;
  if new.notes is null or char_length(btrim(new.notes)) < 10 then
    raise exception 'Say what you checked, in at least 10 characters' using errcode = '22023';
  end if;
  new.question_version := q.version;
  return new;
end;
$$;
revoke all on function private.guard_question_review_insert() from public;
create trigger question_reviews_guard_insert before insert on public.question_reviews
  for each row execute function private.guard_question_review_insert();

-- Approvals that count, for the current version only.
create or replace function private.independent_approvals(p_question uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select id, private.question_version_hash(id) as h from public.questions where id = p_question)
  select case
    when not exists (select 1 from q) then 0
    when exists (select 1 from public.question_reviews r
                 where r.question_id = p_question and r.decision = 'reject') then 0
    when exists (select 1 from public.question_reviews r, q
                 where r.question_id = q.id and r.decision = 'request_changes' and r.version_hash = q.h) then 0
    else (select count(distinct r.reviewer)::int
          from public.question_reviews r, q
          where r.question_id = q.id and r.decision = 'approve' and r.version_hash = q.h
            and private.question_reviewer_conflict(q.id, r.reviewer) is null
            and private.user_has_permission(r.reviewer, 'questions.review'))
  end;
$$;

create or replace function private.approvals_needed(p_origin public.content_origin)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when p_origin = 'ai_generated' then 2 else 1 end;
$$;
revoke all on function private.approvals_needed(public.content_origin) from public;

-- `approved` joins `published` in needing the counting approvals.
create or replace function private.guard_question_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  needed integer;
begin
  -- Seeds, migrations and server jobs (no signed-in user) are not reviews.
  if (select auth.uid()) is null then return new; end if;
  if (tg_op = 'INSERT' and new.rights_status <> 'pending')
     or (tg_op = 'UPDATE' and new.rights_status is distinct from old.rights_status) then
    if not private.can_manage_rights() then
      raise exception 'Only a rights manager can change a question''s rights status' using errcode = '42501';
    end if;
  end if;
  if new.workflow_state in ('approved', 'published')
     and (tg_op = 'INSERT' or old.workflow_state is distinct from new.workflow_state) then
    if tg_op = 'INSERT' then
      raise exception 'A question is approved or published only after review' using errcode = '42501';
    end if;
    needed := private.approvals_needed(new.origin);
    if private.independent_approvals(new.id) < needed then
      raise exception 'This needs % independent approval(s) of the current version', needed
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Workflow functions
-- ---------------------------------------------------------------------------
create or replace function private.require_question_editor()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_permission('questions.edit');
  -- Contributors hold questions.edit but cannot read keys under RLS; their
  -- own drafting area is a later slice.
  if not private.can_manage_content() then
    raise exception 'Only content admins can edit questions for now' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_question_editor() from public;

-- Saves a new question (p_question null) or a new version of an editable
-- one. The payload is the one ingest_question takes, already validated and
-- verified by the question service.
create or replace function public.save_question_draft(
  p_question uuid,
  p_expected_version integer,
  p_payload jsonb,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
  qid uuid;
  v integer;
  previous text;
  h text;
  note text := btrim(coalesce(p_note, ''));
begin
  perform private.require_question_editor();
  if char_length(note) < 3 or char_length(note) > 1000 then
    raise exception 'Say what changed, in 3 to 1000 characters' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Nothing to save' using errcode = '22023';
  end if;

  if p_question is null then
    insert into public.questions (code, type, stem, origin, content_hash)
    values (p_payload ->> 'code', (p_payload ->> 'type')::public.question_type, p_payload ->> 'stem',
            'owner_authored', p_payload ->> 'content_hash')
    returning * into q;
    qid := q.id;
    v := 1;
  else
    select * into q from public.questions where id = p_question for update;
    if not found then raise exception 'Unknown question' using errcode = 'P0002'; end if;
    if q.origin not in ('owner_authored', 'ai_generated', 'synthetic_fixture') then
      raise exception 'Official and licensed questions change through intake, not the editor'
        using errcode = '42501';
    end if;
    if not private.question_editable(q.workflow_state) then
      raise exception 'Only a draft or a question returned for changes can be edited'
        using errcode = '22023';
    end if;
    if p_expected_version is distinct from q.version then
      raise exception 'Someone saved a newer version (%); reload before editing', q.version
        using errcode = '40001';
    end if;
    if (p_payload ->> 'code') is distinct from q.code then
      raise exception 'A question''s code cannot change' using errcode = '22023';
    end if;
    -- Keep the version being replaced, if it was never recorded (seeded or
    -- ingested questions): it is the author's, not this editor's.
    previous := private.record_question_version(
      q.id, q.version, 'Version before editing (recorded automatically)', q.created_by);
    qid := q.id;
    v := q.version + 1;
    update public.questions
    set type = (p_payload ->> 'type')::public.question_type,
        stem = p_payload ->> 'stem',
        content_hash = p_payload ->> 'content_hash',
        version = v
    where id = qid;
    delete from public.question_options where question_id = qid;
    delete from public.explanations where question_id = qid;
    delete from public.question_topics where question_id = qid;
    delete from public.question_track_map where question_id = qid;
  end if;

  insert into public.question_options (question_id, label, body, sort_order)
  select qid, o.key, o.value #>> '{}', (row_number() over (order by o.key))::smallint
  from jsonb_each(coalesce(p_payload -> 'options', '{}'::jsonb)) o;

  insert into public.question_answers (question_id, key, verification, verification_detail, verified_at)
  values (qid, p_payload -> 'key', (p_payload ->> 'verification')::public.verification_status,
          p_payload ->> 'verification_detail',
          case when p_payload ->> 'verification' <> 'unverified' then now() end)
  on conflict (question_id) do update
  set key = excluded.key, verification = excluded.verification,
      verification_detail = excluded.verification_detail, verified_at = excluded.verified_at;

  insert into public.explanations (question_id, body, method_label, reference_solution)
  values (qid, p_payload ->> 'explanation',
          case when p_payload ? 'solution' then 'computed' end, p_payload -> 'solution');

  insert into public.question_topics (question_id, topic_id, is_primary, classified_by, score)
  select qid, (t ->> 'topic_id')::uuid, true, (t ->> 'classified_by')::public.classification_source,
         (t ->> 'score')::numeric
  from jsonb_array_elements(coalesce(p_payload -> 'tracks', '[]'::jsonb)) t;

  insert into public.question_track_map (question_id, track_id, difficulty, difficulty_source)
  select qid, (t ->> 'track_id')::uuid, (t ->> 'difficulty')::smallint, 'heuristic'
  from jsonb_array_elements(coalesce(p_payload -> 'tracks', '[]'::jsonb)) t;

  h := private.question_version_hash(qid);
  if previous is not null and h = previous then
    raise exception 'Nothing changed; there is no new version to save' using errcode = '22023';
  end if;
  insert into public.question_versions (question_id, version, version_hash, snapshot, note, saved_by)
  values (qid, v, h, private.question_snapshot(qid), note, (select auth.uid()));
  return jsonb_build_object('id', qid, 'version', v, 'version_hash', h);
end;
$$;

create or replace function public.submit_question_for_review(p_question uuid, p_version_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
  h text;
begin
  perform private.require_question_editor();
  select * into q from public.questions where id = p_question for update;
  if not found then raise exception 'Unknown question' using errcode = 'P0002'; end if;
  if not private.question_editable(q.workflow_state) then
    raise exception 'Only a draft or a question returned for changes can be sent to review'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.question_answers where question_id = q.id) then
    raise exception 'Record an answer key first' using errcode = '22023';
  end if;
  if not exists (select 1 from public.question_track_map where question_id = q.id) then
    raise exception 'Place the question in at least one track first' using errcode = '22023';
  end if;
  h := private.question_version_hash(q.id);
  if lower(coalesce(p_version_hash, '')) <> h then
    raise exception 'The question changed since you opened it; reload first' using errcode = '22023';
  end if;
  perform private.record_question_version(
    q.id, q.version, 'Version sent to review (recorded automatically)', q.created_by);
  update public.questions
  set workflow_state = 'in_review', review_requested_at = now(), review_requested_by = (select auth.uid())
  where id = q.id;
  return jsonb_build_object('state', 'in_review', 'version', q.version, 'version_hash', h);
end;
$$;

create or replace function public.review_question(
  p_question uuid,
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
  q public.questions;
  h text;
  n integer;
  needed integer;
  next_state public.workflow_state;
begin
  perform private.require_permission('questions.review');
  select * into q from public.questions where id = p_question for update;
  if not found then raise exception 'Unknown question' using errcode = 'P0002'; end if;
  if q.workflow_state <> 'in_review' then
    raise exception 'Only a question in review can be reviewed' using errcode = '22023';
  end if;
  if p_decision is null then
    raise exception 'Approve, request changes or reject' using errcode = '22023';
  end if;
  h := private.question_version_hash(q.id);
  if lower(coalesce(p_version_hash, '')) <> h then
    raise exception 'The question changed since you opened it; reload and review the current version'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.question_reviews
             where question_id = q.id and reviewer = (select auth.uid()) and version_hash = h) then
    raise exception 'You have already recorded a decision on this version' using errcode = '42501';
  end if;

  -- The insert trigger checks permission, independence, hash and notes again.
  insert into public.question_reviews (question_id, decision, notes, version_hash)
  values (q.id, p_decision, btrim(coalesce(p_notes, '')), h);

  needed := private.approvals_needed(q.origin);
  n := private.independent_approvals(q.id);
  next_state := case p_decision
    when 'reject' then 'rejected'::public.workflow_state
    when 'request_changes' then 'changes_requested'::public.workflow_state
    else case when n >= needed then 'approved'::public.workflow_state
              else 'in_review'::public.workflow_state end
  end;
  if next_state <> q.workflow_state then
    update public.questions set workflow_state = next_state where id = q.id;
  end if;
  return jsonb_build_object('state', next_state, 'approvals', n, 'needed', needed);
end;
$$;

create or replace function public.publish_question(p_question uuid, p_version_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
begin
  perform private.require_permission('questions.publish');
  select * into q from public.questions where id = p_question for update;
  if not found then raise exception 'Unknown question' using errcode = 'P0002'; end if;
  if q.workflow_state <> 'approved' then
    raise exception 'Only an approved question can be published' using errcode = '22023';
  end if;
  if lower(coalesce(p_version_hash, '')) <> private.question_version_hash(q.id) then
    raise exception 'The question changed since you opened it; reload first' using errcode = '22023';
  end if;
  if q.origin = 'synthetic_fixture' then
    raise exception 'A synthetic test fixture is never published' using errcode = '22023';
  end if;
  if q.rights_status <> 'cleared' then
    raise exception 'A rights manager must clear this question''s rights first' using errcode = '22023';
  end if;
  -- The publication trigger checks the approvals again.
  update public.questions set workflow_state = 'published' where id = q.id;
  update public.explanations set workflow_state = 'published' where question_id = q.id;
  return jsonb_build_object('state', 'published');
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Staff views
-- ---------------------------------------------------------------------------
create or replace function public.admin_question(p_question uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q public.questions;
  h text;
  me uuid := (select auth.uid());
begin
  if not private.can_see_questions() then
    raise exception 'questions permission required' using errcode = '42501';
  end if;
  select * into q from public.questions where id = p_question;
  if not found then
    raise exception 'Unknown question' using errcode = 'P0002';
  end if;
  h := private.question_version_hash(q.id);
  return jsonb_build_object(
    'id', q.id, 'code', q.code, 'type', q.type, 'stem', q.stem, 'origin', q.origin,
    'official_exam_ref', q.official_exam_ref,
    'has_generation_record', q.generation_record is not null,
    'rights_status', q.rights_status, 'workflow_state', q.workflow_state, 'version', q.version,
    'version_hash', h, 'editable', private.question_editable(q.workflow_state),
    'content_hash', q.content_hash, 'created_at', q.created_at, 'updated_at', q.updated_at,
    'review_requested_at', q.review_requested_at,
    'created_by_me', q.created_by = me,
    'source', (select jsonb_build_object('code', s.code, 'title', s.title, 'tier', s.tier)
               from public.sources s where s.id = q.source_id),
    'options', coalesce((select jsonb_agg(jsonb_build_object('label', o.label, 'body', o.body)
                                          order by o.sort_order, o.label)
                         from public.question_options o where o.question_id = q.id), '[]'::jsonb),
    'answer', (select jsonb_build_object('key', a.key, 'verification', a.verification,
                                         'verification_detail', a.verification_detail)
               from public.question_answers a where a.question_id = q.id),
    'explanations', coalesce((select jsonb_agg(jsonb_build_object(
                                'body', e.body, 'method_label', e.method_label,
                                'workflow_state', e.workflow_state,
                                'has_reference_solution', e.reference_solution is not null,
                                'reference_solution', e.reference_solution)
                                order by e.created_at, e.id)
                              from public.explanations e where e.question_id = q.id), '[]'::jsonb),
    'tracks', coalesce((select jsonb_agg(jsonb_build_object(
                          'code', t.code, 'name', t.name, 'difficulty', m.difficulty,
                          'difficulty_source', m.difficulty_source,
                          -- The topic of this question in the track's syllabus versions, for the editor.
                          'topic_code', (select tp.code from public.question_topics qt
                                         join public.topics tp on tp.id = qt.topic_id
                                         join public.topic_track_map ttm on ttm.topic_id = qt.topic_id
                                         join public.syllabus_versions sv on sv.id = ttm.version_id
                                         where qt.question_id = q.id and sv.track_id = t.id
                                         order by sv.is_current desc, tp.code limit 1))
                          order by t.code)
                        from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
                        where m.question_id = q.id), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(jsonb_build_object(
                          'code', tp.code, 'name', tp.name, 'chapter', c.name, 'subject', s.name,
                          'is_primary', qt.is_primary, 'classified_by', qt.classified_by)
                          order by qt.is_primary desc, tp.code)
                        from public.question_topics qt
                        join public.topics tp on tp.id = qt.topic_id
                        join public.chapters c on c.id = tp.chapter_id
                        join public.subjects s on s.id = c.subject_id
                        where qt.question_id = q.id), '[]'::jsonb),
    'independent_approvals', private.independent_approvals(q.id),
    'approvals_needed', private.approvals_needed(q.origin),
    'my_conflict', private.question_reviewer_conflict(q.id, me),
    'may_review', private.has_permission('questions.review')
                  and private.question_reviewer_conflict(q.id, me) is null,
    'decided_on_current', exists (select 1 from public.question_reviews r
                                  where r.question_id = q.id and r.reviewer = me and r.version_hash = h),
    'owner_accounts_listed', exists (select 1 from private.owner_accounts),
    'versions', coalesce((select jsonb_agg(jsonb_build_object(
                            'version', v.version, 'version_hash', v.version_hash, 'note', v.note,
                            'created_at', v.created_at, 'by_me', v.saved_by = me,
                            'current', v.version_hash = h)
                            order by v.version desc)
                          from (select * from public.question_versions
                                where question_id = q.id order by version desc limit 50) v), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object(
                           'decision', r.decision, 'notes', r.notes, 'created_at', r.created_at,
                           'question_version', r.question_version,
                           'current_version', r.version_hash = h,
                           'by_me', r.reviewer = me,
                           'by_author', r.reviewer is not distinct from q.created_by)
                           order by r.created_at)
                         from public.question_reviews r where r.question_id = q.id), '[]'::jsonb));
end;
$$;

-- One saved version's snapshot, for reading back what was reviewed.
create or replace function public.admin_question_version(p_question uuid, p_version integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.question_versions;
begin
  if not private.can_see_questions() then
    raise exception 'questions permission required' using errcode = '42501';
  end if;
  select * into v from public.question_versions where question_id = p_question and version = p_version;
  if not found then raise exception 'Unknown version' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'version', v.version, 'version_hash', v.version_hash, 'note', v.note,
    'created_at', v.created_at, 'by_me', v.saved_by = (select auth.uid()),
    'snapshot', v.snapshot,
    'current', v.version_hash = private.question_version_hash(p_question));
end;
$$;

-- The review queue: questions in review (oldest request first), or approved
-- ones awaiting publication.
create or replace function public.admin_review_queue(
  p_state public.workflow_state default 'in_review',
  p_limit integer default 50,
  p_after timestamptz default null,
  p_after_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not (private.has_permission('questions.review') or private.has_permission('questions.publish'))
     or not private.can_see_questions() then
    raise exception 'questions.review or questions.publish permission required' using errcode = '42501';
  end if;
  if p_state is null or p_state not in ('in_review', 'approved') then
    raise exception 'The queue lists questions in review or approved' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', x.id, 'code', x.code, 'type', x.type, 'origin', x.origin,
      'workflow_state', x.workflow_state, 'rights_status', x.rights_status, 'version', x.version,
      'queued_at', x.queued_at,
      'stem_preview', left(x.stem, 160),
      'tracks', coalesce((select jsonb_agg(t.code order by t.code)
                          from public.question_track_map m join public.exam_tracks t on t.id = m.track_id
                          where m.question_id = x.id), '[]'::jsonb),
      'verification', (select a.verification from public.question_answers a where a.question_id = x.id),
      'approvals', private.independent_approvals(x.id),
      'approvals_needed', private.approvals_needed(x.origin),
      'decided_on_current', exists (select 1 from public.question_reviews r
                                    where r.question_id = x.id and r.reviewer = me
                                      and r.version_hash = private.question_version_hash(x.id)),
      'my_conflict', private.question_reviewer_conflict(x.id, me))
      order by x.queued_at, x.id)
    from (
      select q.*, coalesce(q.review_requested_at, q.updated_at) as queued_at
      from public.questions q
      where q.workflow_state = p_state
        and (p_after is null
             or (coalesce(q.review_requested_at, q.updated_at), q.id) > (p_after, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
      order by coalesce(q.review_requested_at, q.updated_at), q.id
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) x
  ), '[]'::jsonb);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_question_draft(uuid, integer, jsonb, text)',
    'public.submit_question_for_review(uuid, text)',
    'public.review_question(uuid, text, public.review_decision, text)',
    'public.publish_question(uuid, text)',
    'public.admin_question(uuid)',
    'public.admin_question_version(uuid, integer)',
    'public.admin_review_queue(public.workflow_state, integer, timestamptz, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
