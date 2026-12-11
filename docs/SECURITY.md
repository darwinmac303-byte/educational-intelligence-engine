# Security & Privacy

**Before any real student account:** read
`docs/security/REAL_USER_SECURITY_REVIEW.md` (2026-12-05), which lists the
gaps that block real users in ten areas.

Status: policies written in Phase 0; partly **Implemented** in M1–M7 and the
2026-12-02 stabilisation. §11 lists what is implemented and tested versus
still planned; a policy below that is not in §11 is not implemented yet.

## 1. Threat model (summary)

| Asset | Threat | Primary control |
|---|---|---|
| Student accounts | credential stuffing, session theft | Supabase Auth, rate limits, HTTP-only Secure SameSite cookies, MFA required for admin and reviewer accounts (ADR-003, Accepted 2026-11-29) |
| Student data (minors) | unauthorised read | RLS on every user table, least-privilege roles |
| Exam integrity | reading answers during exam, tampering with timer/score | answers hidden by RLS until submit; server-side timer and scoring |
| Question bank & content | scraping, bulk theft | auth + rate limiting on content endpoints; no bulk export to students |
| Service-role key | leak to client | server-only module, lint rule, secret scanning |
| AI layer | prompt injection, data exfiltration, cost abuse | retrieved text treated as data, no tools with side effects in tutor, per-user quotas |
| Admin functions | privilege escalation | `user_roles` not writable by users, server + RLS checks, audit log |
| Content integrity | unreviewed or unlicensed content published; reviewer approving own work | workflow enforced by DB triggers and security-definer functions (`CONTENT_PIPELINE.md`), separation of duties, append-only audit log (hash chaining PROPOSED, NOT APPROVED) |

## 2. Authentication

- Supabase Auth with `@supabase/ssr` cookie sessions; session refresh in
  middleware.
- Email verification required before exam/tutor access.
- Sign-in methods: Google (Supabase Auth's Google provider, PKCE) and
  email + password (owner directive 2026-12-02; note under ADR-003).
- Password policy: min 8 chars with letters and digits (enforced by Supabase
  Auth and by Zod before the request), checked against the leaked-password
  list on the hosted project (Supabase setting).
- The post-sign-in `next` parameter is accepted only as a same-origin path
  (`src/lib/safe-redirect.ts`), so the callback cannot be used as an open
  redirect.
- Admin and reviewer accounts must use MFA.
- Auth endpoints rate-limited (Supabase built-in + app-level).

## 3. Authorisation

- Defence in depth: service layer checks *and* RLS.
- Every table has RLS enabled at creation; a migration test fails if any
  public table has RLS disabled.
- Roles from `user_roles` via a `security definer` helper `has_role(role)`
  with a pinned `search_path`.
- `security definer` functions are reviewed individually, set
  `search_path = ''`, and validate their inputs.
- **Admin control centre (PF-1, ADR-034 Proposed).** Pages and services
  check named permissions (`src/server/authz/permissions.ts`, mirrored by
  `private.role_permissions()` and `private.has_permission()`), never roles.
  Every admin page calls `guardAdminPage()` (session, then the page's
  permission; signed out → sign-in, otherwise 404 so the control centre does
  not reveal itself) before reading any data; layouts are not relied on
  because they do not re-run on client navigation. Admin data that needs
  protection is read through `security definer` functions that check the
  permission again (today: `public.admin_audit_log()`, which needs
  `audit.read` and returns rows about people only to `roles.manage`
  holders). The audit-log table stays closed to every client role.
  `exams.configure` and `roles.manage` belong to `super_admin` only. The
  Overview page needs `admin.access`; its figures come from
  `public.admin_overview()` and need `overview.read`.
- **Exam configuration (ADR-033, 2026-12-05).** Track visibility is
  decided in the database (`private.track_open_to_me`): visitors and real
  accounts see only `active` tracks (none today); staff and synthetic
  accounts also see `internal` and `beta` ones. Configuration changes go
  only through `exams.configure` functions, are validated, and are audited
  even when the service role writes. No call activates a track as a side
  effect.
- **Material intake (PF-4).** Uploads go to the private `intake` bucket:
  insert only for `uploads.create` and only at a name of the form
  `<sha256>/<uuid>`, read only for intake staff, no update or delete policy,
  no public URL (60-second signed links). The browser hashes the file, the
  server checks the permission and issues a one-time signed upload URL, and
  the browser sends the bytes straight to Storage, so no large body passes
  through Next (no raised body limit). The server then downloads the object,
  re-hashes it, decides the type from the bytes (`%PDF-` or valid UTF-8
  text) and refuses if the hash differs from the name. The register
  function also requires the name to start with the claimed hash and the
  object to belong to the caller with the claimed size. A duplicate is
  recognised only after the existing record's stored bytes are re-hashed.
  The display filename is stripped of paths, control and bidi characters and
  never used as a storage path. Objects whose registration fails are logged
  (`intake.orphaned_object`) but not deleted: clients have no delete path,
  and cleaning them up needs a later service-role job. Rate limiting
  (security review §1) is still missing.
  Rights are recorded only by `rights.manage` and only against a
  non-synthetic source with an active licence row listing `store`.
  Extraction is recorded only by content admins. It runs in the app
  process on a temporary copy (deleted afterwards), with Poppler invoked by
  `execFileSync` (no shell) and no OCR; the synchronous call can block the
  server process for up to 120 s on a large PDF, which is acceptable only
  while staff are synthetic and few (moving extraction to a worker is a
  follow-up). The database computes segment hashes but cannot check the
  text against the file, so it trusts the app server for that. Segments of
  an uploaded document are fixed and cannot be used or derived from until
  review. Review needs two approvals of the exact version hash from current
  `uploads.review` holders other than the uploader, the extractor and the
  owner's accounts. Decisions can only be inserted by the signed-in
  reviewer (a trigger sets the reviewer and re-checks everything; the
  service role has no grant), and `reviewed` is refused without two
  counting approvals for every writer. The owner's accounts must be listed
  in `private.owner_accounts` (service role) once they exist; until then
  the owner exclusion has nobody to exclude (tracked in PROGRESS).
- **Registration is closed (owner decision, 2026-12-05).** Supabase Auth
  refuses sign-ups (`enable_signup: false` in `supabase/config.jsonc`, which
  also stops new accounts through Google), `signUpWithPassword` refuses in
  the service layer, and the login page has no sign-up form. Development
  accounts are synthetic and created with the service role on the local
  stack. An E2E test checks that a direct anonymous `auth.signUp` call is
  refused. Reopening needs the security review and the owner's approval;
  any hosted project must be configured the same way.
- **Student data in admin views (PF-2).** Admin functions return
  aggregates only, and real-student figures count students, never
  attempts. Cells of 1–4 real students are hidden ("Hidden"), with
  complementary suppression so a hidden cell cannot be recovered from the
  others or from the total (`private.suppress_cells`). Synthetic accounts
  (`profiles.is_synthetic`, set at sign-up from reserved test domains, never
  client-writable) are always counted apart from real ones. Residual risk:
  two loads of live figures can differ by one; accepted while no real
  students exist (ADR-034).

## 4. Secrets

- `.env.local` for local development, never committed (`.gitignore`).
- `.env.example` lists variable names only.
- `NEXT_PUBLIC_*` only for the Supabase URL and anon key. The service-role
  key and all model API keys are server-only and imported only from
  `src/server/**` (enforced with an ESLint `no-restricted-imports` rule and
  `import 'server-only'`).
- Vercel environment variables per environment; production keys separate
  from development keys.
- GitHub secret scanning and push protection enabled.

## 5. Input & web security

- Zod validation on every route handler / server action input.
- Parameterised queries only (supabase-js / SQL functions); no string-built
  SQL.
- Markdown/LaTeX rendered with sanitisation (no raw HTML from content or AI
  output).
- Security headers: CSP (nonce-based), HSTS, X-Content-Type-Options,
  Referrer-Policy, frame-ancestors none.
- CSRF: Server Actions' built-in origin check; the proxy (`src/proxy.ts`,
  `src/lib/same-origin.ts`) refuses any non-GET request whose Origin or
  Referer names another host (403). Auth cookies are SameSite=Lax.
- Rate limiting: per-user and per-IP on auth, tutor, answer-save and
  content endpoints. Start with a Postgres-backed limiter; move to an edge
  KV store only if needed (ADR required).
- File uploads (admin only): type/size allow-list, stored in private
  Storage buckets, served via signed URLs.

## 6. Exam integrity

- Questions served one section at a time from the frozen
  `attempt_questions`, never including answers.
- Scoring only in a database function; the client never sends a score.
- Server timestamp is authoritative; late answers rejected.
- Basic anomaly signals (impossible answer speed, many tab switches)
  recorded for review, not auto-punished.

## 7. Privacy — India DPDP Act 2023

The Digital Personal Data Protection Act applies. Key obligations we design
for (to be confirmed with legal advice before public launch):

- **Children (< 18):** verifiable parental/guardian consent before
  processing; **no tracking, behavioural monitoring or targeted advertising
  directed at children.** This directly constrains the ads module: ads
  shown to minors (or users of unknown age) are contextual and
  non-personalised only, with blocked categories and no use of academic
  data (`PRODUCT_SPECIFICATION.md` §4.8). Ad code is never loaded on
  lesson, tutor, practice or exam routes.
- Notice and consent in clear language at sign-up; consent records stored.
- Purpose limitation and data minimisation (see `DATABASE_SCHEMA.md` §12).
- Right to access, correct and erase: self-service export and account
  deletion (with retention exceptions documented).
- Breach response plan before launch.
- Retention (**PROPOSED, NOT APPROVED**, pending legal review): inactive
  accounts reviewed after a defined period (proposal: 3 years); AI chat
  logs retained 12 months unless the student deletes them;
  analytics aggregated/anonymised for model improvement only with consent.
- Device-local student data (student website, 2026-12-09, until the
  Stage 6/7 tables exist): bookmarks (question excerpt and attempt ids),
  problem reports, the weekly study target and unsent answers are kept in
  the browser's `localStorage`, the theme in a cookie. Nothing there is
  sent to a third party; Settings › Privacy lists it and clears it (never
  the unsent answers). On a shared device another user of the same browser
  profile could read it, so the Stage 6/7 server tables remain the target.
- Model providers: only those contractually not training on our data;
  minimise PII sent (no names/emails in prompts). Content and student
  data sent to a provider follow `AI_DATA_GOVERNANCE.md` (PROPOSED).

## 8. Logging & audit

- Structured logs without secrets, tokens, passwords or full PII.
- `audit_log` for every admin/reviewer write, role change and data export.
- AI usage logged with user ID for quota/cost, content logged only per the
  retention policy.

## 9. Dependency & supply chain

- Lockfile committed; `npm audit` and Dependabot alerts in CI.
- Minimal dependencies; new ones noted in the PR.
- Pinned GitHub Actions by SHA.

## 10. Security testing

RLS test suite (pgTAP) for every policy, auth tests, API authorisation
tests (student A cannot read student B), dependency scanning, and an
OWASP Top 10 review in Phase 12 before beta.

## Content rights (2026-12-02, ADR-026 Proposed)

Licences, source documents and extracted segments are readable only by
content staff and rights managers; students and visitors have no access.
Only rights managers (and super admins) create licences or change a
source's tier. Rights checks run in the database (`source_permits` and
triggers), so a service bug or a hand-built manifest cannot store,
publish or export content its licence does not cover. Signed agreements
are never in git; the registry cites their private-store path and
SHA-256. Extraction tools are run with `execFile` and fixed arguments
(no shell). Details: `CONTENT_PIPELINE.md` §6.

Hardening (2026-12-02 stabilisation, `20261202220000_rights_hardening.sql`):
provenance cannot be rewritten after storage (a document cannot move to a
more permissive source, a segment cannot move between documents, a decided
licence cannot go back to draft), a published question's rights are
re-checked whenever its source changes, and a question whose stem copies
stored text must name the segment it came from. Residual risks: a person
with content-admin rights can still register a file under the wrong source
at upload time, and can paraphrase stored text; both need the human review
in the content pipeline. The YAML registry used by the offline tools is
authorised by PR review, so `content/registry/` should have the owner as
code owner.

## Knowledge Layer (P1-M1, 2026-12-03)

- `knowledge_entries`, `knowledge_track_map` and `concept_edges` are
  read-only to every signed-in role; the seed and the service role write
  them. Anon and students see only entries that are `approved` and whose
  effective uses include `display`; content staff see all. Reviewer ids in
  approved entries are visible with them (pseudonymous `reviewer:<id>`).
- Effective uses are computed when the seed is built. A licence change
  needs a reseed; licences with start or expiry dates are refused by the
  checker until licence validity is checked at read time.
- Human review records are bound to the entry's version and content hash
  and to the owner-controlled `knowledge/reviewers.yaml`. A guardrail
  refuses agent commits that add review records or edit the reviewer list,
  and `scripts/dev/merge-pr.mjs` never self-merges such a PR. The same
  applies to any agent change under `eval/engine/rankings/` (EIE-06 expert
  judgements, P1-M6). The evaluation script reads ranking sets only from
  that directory, and never from a file that an agent commit has touched. These are
  mechanical checks, not a security boundary.
- `question_concepts`: content admins write; `confirmed_by` is set to the
  confirming user by trigger; `assigned_by` never changes; engine rows stay
  suggestions.

## 11. Implementation status (stabilisation, 2026-12-02)

Implemented and tested (pgTAP, unit, integration or E2E):

- RLS on every table, checked by `01_rls_enabled`; per-role tests 02–11.
- Students' attempts, responses and analytics are isolated: E2E
  `journey.spec.ts` signs in two synthetic students and checks that one
  cannot read the other's attempt page, API record or list.
- Exam integrity (`20261202230000`): answer keys and explanations of a
  question in a running exam are not reachable through practice or review;
  submission is idempotent; at most 5 open attempts.
- Open-redirect guard on `next` (`src/lib/safe-redirect.ts`), including
  `/.//host` style paths.
- Cross-site write refusal in the proxy (above).
- Responses that depend on the session are `private`, never shared-cache.
- The engine classify endpoint requires a signed-in user.
- Source registry: visitors and students see only `official_public`
  sources (`20261202250000`); content staff see all.
- Content rights gates and their bypass tests (08, 10) — see "Content
  rights" below.

Not implemented yet (still policy only): rate limiting; nonce-based CSP
(other security headers are set in `next.config.ts`); MFA enforcement for
staff; anomaly signals in exams; DPDP consent and export/delete flows;
audit of service-role writes; Markdown/LaTeX rendering (content is shown
as plain text today).

## Owner console and role-based login (2026-12-10, ADR-036 Proposed)

- **Where roles come from.** Only `public.user_roles`, read per request through
  `public.my_access()`. Clients never send a role; `user_roles` has no client
  grant. A role change therefore applies on the caller's next request, in
  existing sessions (pgTAP 20, integration and E2E tests).
- **Owner.** `super_admin` is the Owner. It is granted only by
  `npm run accounts:provision` (local stack, service-role key, synthetic
  domains only); every in-app grant/revoke function refuses it, and nobody can
  change their own roles or status.
- **Admins** hold the existing staff roles; `roles.manage`, `settings.manage`
  and `exams.configure` stay Owner-only.
- **Guards.** `/owner` pages: signed out → sign-in; not active staff → 404;
  staff without the section's permission → 403 page. Server actions re-check
  the permission, and every database function checks it again (42501).
- **Suspension** (`students.manage_access`, student-only accounts): sets
  `profiles.account_status`, bans the auth user (far-future `banned_until`;
  `infinity` breaks Supabase Auth) and deletes their sessions; app pages read
  the status per request. The database enforces it for sessions that already
  exist (`20261210110000_suspension_enforcement.sql`): an access token stays
  valid until it expires (≤ 1 hour) and PostgREST checks only its signature,
  so every table in `public` carries a RESTRICTIVE policy
  `not private.is_suspended()` for `authenticated`, and PostgREST's
  `db_pre_request` hook (`private.reject_suspended_request`) refuses every
  Data API request from a suspended account with 42501, which also covers
  security-definer functions that bypass RLS. Both read
  `profiles.account_status` on each request, so suspension and reactivation
  apply to the next request. pgTAP `21_suspension` fails if a table lacks the
  policy or the hook is unset.
- **Audit.** Role grants/revokes (existing trigger), student record views,
  suspensions, flag changes and curriculum confirmation are in `audit_log`.
- **Session expiry.** The proxy protects every student and owner route and
  tells the sign-in page when a dead session cookie was present.
- **Secrets.** No service-role key in app code; an E2E test scans the built
  browser bundle for the local service key, secret key and JWT secret.
- **Still required before real users:** MFA for staff (TOTP not wired),
  the full security review, and owner approval.


## JEE short notes (2026-12-11, ADR-037 Proposed)

- PDFs are not public: no file in `public/`; the only way to them is
  `GET /api/v1/study-notes/{subject}/{slug}/file`, which needs a signed-in,
  active (not suspended) account with a JEE Main or JEE Advanced enrolment,
  and returns 401/403/404 JSON otherwise. Responses are `private` (never in a
  shared cache) and `noindex`.
- No path from the request reaches the filesystem: the subject must be one of
  three codes and the slug must match a manifest entry; the served bytes must
  match the manifest's SHA-256 and size or the request fails (500, logged
  without user data).
- Production builds hide the whole feature unless `EIE_STUDY_NOTES_PREVIEW=1`.
  Registration stays closed; no real students.
- E2E covers signed-out, NEET-student, unknown-subject/chapter and encoded
  path-traversal requests.
