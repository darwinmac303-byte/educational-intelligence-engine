-- PF-1 — two staff roles for the admin control centre (ADR-034, Proposed;
-- docs/architecture/PLATFORM_ARCHITECTURE.md §3.1).
--
--   support  reads student account status and manages access; no content
--            writes, no export.
--   analyst  reads aggregates and engine evaluation; no individual student
--            data.
--
-- Enum values are added in their own migration: a value added by
-- `alter type ... add value` cannot be used in the same transaction.
alter type public.app_role add value if not exists 'support';
alter type public.app_role add value if not exists 'analyst';
