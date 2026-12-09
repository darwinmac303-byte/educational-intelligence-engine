# Security review before real student accounts

Status: **Review document, 2026-12-05.** Requested by the owner on
2026-12-05 (message cmsg_01Uzs1TTmGhP8xXZMno9eUXS1TjJJ4yZkCBuuRWqhHjEy2)
before any real student account exists. It records what is implemented
and tested today, what is missing, and what must be true before the owner
is asked to admit real users. It approves nothing: real users, a hosted
environment and public deployment stay forbidden until the owner decides.

Scope: the code on `main` after PR 34 (927641c), the local Supabase stack
only. No hosted project exists. Every "Tested" below names the test; every
gap is a gap, not a plan that has been carried out.

Status words follow CLAUDE.md §5: *Planned → In progress → Implemented →
Tested → Production ready*. Nothing here is Production ready.

## 0. Summary

| # | Area | Today | Blocks real users? |
|---|---|---|---|
| 1 | Authentication | Tested locally; registration closed; no MFA for staff; no app-level rate limits | **Yes**: staff MFA, rate limits, hosted Auth settings |
| 2 | Admin privilege escalation | Tested: roles only via service role, audited; permission checked in page, service and SQL | **Yes**: staff MFA (a stolen staff password is a full staff session) |
| 3 | Database RLS | Tested: RLS on every public table, per-role pgTAP | No, keep extending with each migration |
| 4 | Student data isolation | Tested: cross-student E2E, aggregate-only admin views with suppression | **Yes**: audited individual-student view for support (PF-9) and the residual differencing risk |
| 5 | File upload security | Built and tested for staff (PF-4, PRs 39–41: private bucket, re-hash, type sniffing, duplicates); no virus scanning, no audit rows for download links (corrected 2026-12-09; this row said "not built") | Not for students (staff-only feature); virus scanning before hosted uploads |
| 6 | Content approval permissions | Tested: author cannot approve own item, DB-enforced; service-role writes bypass the check | **Yes**: refuse service-role publishing; bind approvals to the exact version |
| 7 | Audit logs | Tested for staff writes through the app; service-role writes unaudited; individual-student reads not audited yet | **Yes**: audit every individual-student read; decide audit-log retention |
| 8 | Data retention and deletion | Cascade deletes exist; no self-service export/delete; retention periods unapproved | **Yes**: DPDP flows and an approved retention schedule |
| 9 | Minors' privacy | Policy only: parental consent, no tracking/targeted ads for children | **Yes**: age and consent flow, legal review |
| 10 | Backup and recovery | Nothing hosted; schema reproducible from migrations | **Yes**: backup plan and a tested restore on the chosen plan |

The owner decisions this needs are listed in §11.

## 1. Authentication

**Implemented and tested**
- Supabase Auth with `@supabase/ssr` cookie sessions; `src/proxy.ts`
  refreshes the session. Email + password and Google (PKCE) sign-in
  (`e2e/auth.spec.ts`: PKCE start, bad code rejected).
- **Registration closed** (2026-12-05): `enable_signup: false`
  (`supabase/config.jsonc`), `REGISTRATION_OPEN = false` in
  `src/server/auth/auth-service.ts` (unit test: never reaches Auth), no
  sign-up form; E2E asserts a direct anonymous `auth.signUp` returns
  `signup_disabled`.
- Email confirmation required (`enable_confirmations: true`); unconfirmed
  accounts cannot sign in and are not counted as students.
- Password minimum 8 characters, Zod check before the request.
- Open-redirect guard on `next` (`src/lib/safe-redirect.ts`, unit tests).
- Cross-site writes refused in the proxy (403) and SameSite=Lax cookies.
- JWT expiry 3600 s; refresh-token rotation on.

**Gaps**
- **No MFA.** ADR-003 (accepted) requires MFA for admin and reviewer
  accounts. TOTP enrolment is off in the local config and no admin page
  checks the session's assurance level (`aal2`). **Corrected 2026-12-09:**
  this review said MFA is a paid Supabase feature, following a comment in
  the generated config. Supabase's documentation states that the TOTP MFA
  API "is free to use and is enabled on all Supabase projects by default";
  only phone (SMS) MFA is a paid add-on. TOTP for staff is therefore an
  implementation task, not a cost decision.
- **No app-level rate limiting** (SECURITY.md §5 policy only). Supabase's
  built-in limit (30 sign-in requests per 5 minutes per IP locally) is the
  only control.
- Leaked-password check and password strength rules are hosted-project
  settings; nothing is hosted.
- Google sign-in needs the owner's OAuth client; with sign-up closed it
  can only sign in existing accounts.

**Required before real users**
1. TOTP MFA enrolment for every staff role, and `guardAdminPage` /
   `requireStaff` refuse sessions below `aal2` (with E2E).
2. Rate limits on sign-in, answer saving and content endpoints, with tests.
3. A hosted-Auth settings checklist (sign-up mode, confirmations, leaked
   passwords, redirect allow-list, SMTP) applied and verified by a person.
4. An invite-only sign-up path (ADR-034 item 6) instead of open sign-up,
   if and when the owner opens access.

## 2. Admin privilege escalation

**Implemented and tested**
- `user_roles` is closed to `anon` and `authenticated` (no insert, update
  or delete); roles change only through the service role, and every change
  is written to the append-only `audit_log` by trigger
  (`20261202100000_identity_foundation.sql`; pgTAP 02, 13).
- Permissions are named and mapped from roles in SQL
  (`private.role_permissions`) and TypeScript (`ROLE_PERMISSIONS`), with a
  parity test (`src/server/authz/permissions.test.ts`).
- Three checks for admin data: page guard (`guardAdminPage` on every admin
  page, E2E for student 404 and support scope), service (`requireStaff`),
  and `security definer` functions that check `private.has_permission`
  (pgTAP 13, 14). `exams.configure` and `roles.manage` belong to
  `super_admin` only.
- `profiles.is_synthetic` and roles are not client-writable.

**Gaps**
- No MFA (§1): a stolen staff password gives a full staff session.
- No session limit or re-authentication for sensitive actions (role
  changes, configuration publishing, track activation).
- No UI for role management yet; when it is built it must not let a holder
  grant a role above their own, and the last `super_admin` cannot remove
  themselves.

**Required before real users**: MFA (§1), re-authentication for
`roles.manage` and `exams.configure` actions, and pgTAP tests that no
non-`super_admin` path can write `user_roles`.

## 3. Database row-level security

**Implemented and tested**
- RLS enabled on every public table; `01_rls_enabled` fails if any is not.
- Per-role pgTAP suites 02–14 (242 checks on 2026-12-05).
- `security definer` functions pin `search_path = ''`; `db lint` runs in
  CI at warning level.
- The `audit_log` table is closed to every client role and append-only,
  even for the service role (update, delete, truncate refused by trigger).

**Gaps**: none blocking. Each new table needs RLS tests in the same PR
(CLAUDE.md §8).

## 4. Student data isolation

**Implemented and tested**
- Students read only their own attempts, responses and analytics (RLS;
  `e2e/journey.spec.ts` signs in two synthetic students and checks one
  cannot read the other's attempt page, API record or list).
- Answer keys are hidden during a running exam (`20261202230000`).
- Staff never select student tables directly; admin views are aggregates
  from `security definer` functions. Real figures count students, never
  attempts; cells of 1–4 are hidden with complementary suppression
  (`private.suppress_cells`, pgTAP 14 reproduces the differencing case).
- Real and synthetic accounts are counted apart.

**Gaps**
- Residual risk recorded in ADR-034: two loads of live figures can differ
  by one, revealing that one student acted.
- No individual-student view yet (PF-9). When built: support-only, minimal
  columns, every read audited, synthetic accounts first.

**Required before real users**: snapshot or noisy aggregates (closing the
ADR-034 residual risk), and PF-9's audited individual view with tests.

## 5. File upload security

**Today** (PF-4 first slice, 2026-12-05): staff-only uploads into the
private `intake` bucket are built and tested (see SECURITY.md §3 "Material
intake"); students cannot upload anything. Still missing from the list
below: virus scanning and audit rows for download links.

**Design** (PLATFORM_ARCHITECTURE §5, PF-4): staff-only upload into a
private intake bucket; type and size allow-list checked server-side and by
content sniffing, not by extension; SHA-256 of every file; files never
served publicly, only through short-lived signed URLs to permitted staff;
no execution or rendering of uploaded HTML; filenames never used as paths;
upload never changes Knowledge Layer status (owner rule). Virus scanning
has no free hosted option identified yet: **an open question**.

**Required before PF-4 ships**: storage policies tested in pgTAP
(students and visitors get nothing), MIME sniffing tests, size limits,
and an audit row for every upload, download link and status change.

## 6. Content approval permissions

**Implemented and tested**
- Publishing a question through a signed-in session needs approvals from
  people other than its author: two for AI-generated items, one for other
  origins. Enforced by a trigger, not the app
  (`20261202240000_publication_review.sql`; pgTAP 10). Only a rights
  manager can change a question's rights status (pgTAP 08).
- AI-generated items are labelled and never shown as official questions.
- The owner (`super_admin`) never counts as one of the two reviewers
  (ADR-034 item 7).
- Uploading a document never approves its contents (PLATFORM_ARCHITECTURE
  §5); Knowledge Layer promotion is blocked on the KL licence decision.

**Gaps**
- **The publication trigger skips writes without a signed-in user**
  (seeds, migrations, service-role jobs). Anything holding the service-role
  key can publish without review. Acceptable on the local stack, where only
  synthetic fixtures are seeded; before real users, publishing by the
  service role must be refused or limited to `synthetic_fixture` items, with
  a pgTAP test.
- The approval count is per question, not bound to a content hash of the
  exact version (the ingestion design's `content_approvals` binds to a
  hash; questions should follow it in PF-5).
- No appointed reviewers (`knowledge/reviewers.yaml` is empty), so nothing
  can be approved today. That is correct behaviour.

## 7. Audit logs

**Implemented and tested**
- Append-only `audit_log` with triggers on roles, curriculum, questions,
  reviews, licences, source documents and segments.
- Staff read it only through `admin_audit_log()` (needs `audit.read`;
  rows about people only for `roles.manage`), with keyset paging (E2E).

**Gaps**
- Curriculum and question triggers fire only when `auth.uid()` is set, so
  **service-role writes (seed scripts, migrations) are not audited**
  (SECURITY.md §11).
- Individual-student reads are not audited (no such read exists yet).
- No retention period for `audit_log`; rows about a deleted user keep their
  UUID and before/after values.
- No tamper evidence beyond the append-only trigger (hash chaining is
  PROPOSED, NOT APPROVED).

**Required before real users**: audit every individual-student read and
every export; an approved audit retention period that is compatible with
erasure (§8).

## 8. Data retention and deletion

**Today**
- Deleting an auth user cascades to profiles, roles, enrolments and
  attempts (with their responses and results).
- Reviewer rows use `on delete restrict`, so a staff account that reviewed
  content cannot be deleted silently.

**Gaps**
- No self-service export or account deletion (DPDP rights).
- Retention periods are **PROPOSED, NOT APPROVED** (SECURITY.md §7).
- `audit_log` keeps UUIDs and before/after JSON after deletion (§7).
- Logs: structured server logs do not contain passwords or tokens; log
  retention on a hosted platform is not configured.

**Required before real users**: owner-approved retention schedule (after
legal advice), export and deletion flows with tests, and a documented rule
for what audit data survives an erasure request.

## 9. Minors' and students' privacy

Most students preparing for these exams are under 18. The DPDP Act 2023
requires verifiable parental consent before processing a child's data and
forbids tracking, behavioural monitoring and targeted advertising directed
at children (SECURITY.md §7).

**Today**: policy only. No age capture, no consent records, no parental
consent flow. Ads are off by feature flag and allowed only on dashboard
and curriculum browsing; the AI tutor and external models are off (G-2).

**Required before real users**: legal advice on the DPDP rules in force;
an age and parental-consent flow with stored consent records; a privacy
notice; ads to minors contextual only or off; data minimisation review of
`profiles` (today: display name, class, date of birth, preferred
language; enrolments add a target year). Date of birth in particular needs
a stated purpose or removal.

## 10. Backup and recovery

**Today**: nothing is hosted, so nothing needs backing up. The schema is
fully reproducible from `supabase/migrations/`; seed data from committed
files (`npm run knowledge:seed`). Quarantined source documents live in the
project files folder, not in git.

**Required before real users**: choose a hosted plan (backup frequency and
point-in-time recovery depend on it; **a cost question**), write a restore
runbook, and test a restore into a scratch project before admitting
anyone. Recovery objectives (how much data loss and downtime is
acceptable) are the owner's decision.

## 11. Decisions this needs from the owner

1. MFA for staff: TOTP (free on Supabase; corrected 2026-12-09) or another approach.
2. Hosted plan, region and backup/recovery objectives (cost).
3. Retention periods, after legal advice.
4. Parental-consent approach and legal review under the DPDP Act.
5. Who may be admitted first (for example, invited adult testers before
   any minor).

Until these are decided, the platform stays on the local stack with
synthetic accounts only.
