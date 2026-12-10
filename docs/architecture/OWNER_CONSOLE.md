# Owner console (`/owner`)

Status: **Tested locally** on synthetic accounts (2026-12-10). Not merged or
deployed. Decision record: ADR-036 (Proposed).

## Routes

| Route | Permission | What it does |
|---|---|---|
| `/owner` | `admin.access` | Overview: students, administrators, questions, Knowledge Layer, tracks with activity, recent audit entries, safety switches, pending owner decisions |
| `/owner/students`, `/owner/students/[id]` | `students.read_detail` | Search student accounts; open one (audited); suspend/reactivate with `students.manage_access` |
| `/owner/admins` | `roles.manage` (Owner) | Staff accounts, grant/revoke staff roles, permission matrix |
| `/owner/curriculum` | `curriculum.manage` | Per-track syllabus versions with sources and the class/subject/unit/chapter/topic tree; Owner confirms a draft |
| `/owner/content` | `knowledge.read` | Questions by track and stage, by origin; uploads; Knowledge Layer; explanations. Read-only |
| `/owner/settings` | `settings.manage` (Owner) | Feature flags (audited), access rules, account security, sign out everywhere |
| `/owner/questions`, `/library`, `/knowledge`, `/exams`, `/engine`, `/audit` | as before | Existing modules, moved from `/admin` |

## Accounts for local use

```
npm run db:start && npm run db:reset
EIE_PROVISION_PASSWORD='choose-one' npm run accounts:provision -- --demo
```

creates `owner@`, `content.admin@`, `support@`, `student.a@` and `student.b@`
`synthetic.eie.invalid`. Without `EIE_PROVISION_PASSWORD` a random password
is printed once.

## Not built (honest limits)

- E-mail invitations for new staff (needs mail sending and owner approval).
- MFA for staff; chapter-notes data model; per-user permissions beyond roles.
- Editing syllabus content in the UI (content comes from cited seeds only).

Closed 2026-12-10: a suspended student's unexpired access token no longer
reads anything (restrictive RLS policy on every table + PostgREST pre-request
check, migration `20261210110000_suspension_enforcement.sql`). A new table in
`public` must get the same policy; pgTAP `21_suspension` enforces this.
