-- Publication review and wider copy checks (stabilisation review, 2026-12-02).
--   * One content admin could take a question from draft to published alone
--     and mark its rights cleared alone. Publishing now needs an approval
--     recorded by a different person (two for AI-generated items), and only a
--     rights manager can change rights_status.
--   * The copy check could be passed by naming an unrelated permitted
--     segment, and explanations and options had no check at all.
-- Tests: supabase/tests/database/10_publication_review.test.sql.

create type public.review_decision as enum ('approve', 'request_changes', 'reject');

create table public.question_reviews (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  reviewer uuid not null references auth.users (id) on delete restrict default auth.uid(),
  decision public.review_decision not null,
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  unique (question_id, reviewer)
);
create index question_reviews_question_idx on public.question_reviews (question_id);
alter table public.question_reviews enable row level security;
revoke all on table public.question_reviews from anon, authenticated;
grant select, insert on table public.question_reviews to authenticated;
create policy "Content staff read reviews" on public.question_reviews
  for select to authenticated using ((select private.is_content_staff()));
create policy "Content staff record their own review" on public.question_reviews
  for insert to authenticated
  with check ((select private.is_content_staff()) and reviewer = (select auth.uid()));
-- No update or delete: a review is a permanent record; a new view is a new question version.
create trigger question_reviews_audit after insert on public.question_reviews
  for each row when (auth.uid() is not null) execute function private.audit_curriculum();

-- Approvals by people other than the author, unless anyone rejected it.
create or replace function private.independent_approvals(p_question uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (select 1 from public.question_reviews r
                           where r.question_id = p_question and r.decision = 'reject') then 0
         else (select count(*)::int from public.question_reviews r join public.questions q on q.id = r.question_id
               where r.question_id = p_question and r.decision = 'approve'
                 and r.reviewer is distinct from q.created_by) end;
$$;
revoke all on function private.independent_approvals(uuid) from public;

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
  if new.workflow_state = 'published' and (tg_op = 'INSERT' or old.workflow_state <> 'published') then
    if tg_op = 'INSERT' then
      raise exception 'A question is published only after review' using errcode = '42501';
    end if;
    needed := case when new.origin = 'ai_generated' then 2 else 1 end;
    if private.independent_approvals(new.id) < needed then
      raise exception 'Publishing needs % approval(s) from someone other than the author', needed
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_question_publication() from public;
create trigger questions_guard_publication before insert or update on public.questions
  for each row execute function private.guard_question_publication();

-- Raises when text reproduces a stored segment (40+ normalised characters)
-- unless that segment's source is the source of p_derived_from and permits
-- deriving questions.
create or replace function private.assert_not_copied(p_text text, p_derived_from uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t text := private.norm_text(p_text);
  allowed_source uuid;
  hit record;
begin
  if char_length(t) < 40 then return; end if;
  if p_derived_from is not null then
    select d.source_id into allowed_source
    from public.source_segments s join public.source_documents d on d.id = s.document_id
    where s.id = p_derived_from;
  end if;
  for hit in
    select s.id, d.source_id
    from public.source_segments s join public.source_documents d on d.id = s.document_id
    where strpos(private.norm_text(s.content), t) > 0
  loop
    if allowed_source is null or hit.source_id <> allowed_source
       or not public.source_permits(hit.source_id, 'derive_questions') then
      raise exception 'This text reproduces stored source text (segment %) that it may not use', hit.id
        using errcode = '42501';
    end if;
  end loop;
end;
$$;
revoke all on function private.assert_not_copied(text, uuid) from public;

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

  -- A stem that reproduces stored text must name a segment of the SAME
  -- source, and that source must permit deriving questions.
  if tg_op = 'INSERT' or new.stem is distinct from old.stem
     or new.derived_from_segment_id is distinct from old.derived_from_segment_id then
    perform private.assert_not_copied(new.stem, new.derived_from_segment_id);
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


-- Explanations and options get the same copy check, against the segment
-- their question names.
create or replace function private.guard_child_copy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_not_copied(
    new.body, (select q.derived_from_segment_id from public.questions q where q.id = new.question_id));
  return new;
end;
$$;
revoke all on function private.guard_child_copy() from public;
create trigger explanations_guard_copy before insert or update of body, question_id on public.explanations
  for each row execute function private.guard_child_copy();
create trigger question_options_guard_copy before insert or update of body, question_id on public.question_options
  for each row execute function private.guard_child_copy();
