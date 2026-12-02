# Security & Privacy

Status: **Planned** (Phase 0). Policies here become requirements from
Phase 1 onwards.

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
- CSRF: Server Actions' built-in origin check; route handlers that mutate
  require same-origin and JSON content type.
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
