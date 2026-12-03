-- Stabilisation: the source registry is no longer world-readable.
--
-- Until now every row of public.sources (including tier, notes and the
-- bibliographic records of restricted books) was readable by anon and by
-- every student through the generic "Curriculum is readable" policy. Students
-- and visitors only need the official documents the syllabi cite; content
-- staff and rights managers keep full read access.
drop policy "Curriculum is readable" on public.sources;

create policy "Official sources are public" on public.sources
  for select to anon, authenticated
  using (tier = 'official_public');

create policy "Content staff read all sources" on public.sources
  for select to authenticated
  using ((select private.can_read_sources()));
