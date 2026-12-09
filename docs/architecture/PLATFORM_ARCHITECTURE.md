# EIE platform architecture: admin control centre and student experience

**Status: design (2026-12-05).** Written in answer to the owner's message of
2026-12-05 ("Start building the actual EIE website"). Sections 1 to 6 are the
audit and design the owner asked for before implementation. Nothing here
claims a capability works; status words follow CLAUDE.md §5.1. Parts marked
**BLOCKED** wait for a named owner decision and are not built.

Related: `docs/architecture/ENGINE_INTEGRATION.md` (engine service design),
`docs/DATABASE_SCHEMA.md`, `docs/SECURITY.md`, `docs/CONTENT_PIPELINE.md`,
ADR-033 and ADR-034 in `docs/DECISIONS.md`.

---

## 1. Audit of the existing architecture (2026-12-05, `main` at 4868f3a)

### 1.1 What exists

| Area | Where | Status |
|---|---|---|
| App shell | `src/app/layout.tsx`: one top bar, `max-w-3xl` column, four links | Implemented; a development shell, not a product design |
| Auth | Supabase Auth via `@supabase/ssr`; `src/server/auth/` (email + password, Google callback), `src/proxy.ts` refreshes the session and refuses cross-site writes | Implemented and tested locally. **Sign-up is closed** (owner decision 2026-12-05): `enable_signup: false`, `signUpWithPassword` refuses before calling Auth, no sign-up form; synthetic accounts are created with the service role on the local stack |
| Roles | `app_role` enum: student, contributor, reviewer, senior_reviewer, rights_manager, content_admin, super_admin; `user_roles` with subject/track scopes; `private.has_role()`; every role change audited | Implemented and tested (pgTAP 02, 03). No admin UI; roles granted only by the service role |
| Students | `profiles` (display name, class 9–12/dropper, DOB, language), `student_track_enrollments` (one primary track) | Implemented and tested. No consent records, no synthetic-account marker |
| Reference data | `education_boards`, `exam_tracks` (CBSE, JEE_MAIN, JEE_ADV, NEET_UG; since ADR-033 a `status`, none `active`), `classes` (9, 10, 11, 12, dropper) | Implemented. **No class 8** in `classes`; CBSE configurations may name classes 8–12 (ADR-033, `exam_configurations`) |
| Curriculum | subjects, chapters, topics, syllabus versions with sources and status, per-track mapping tables | Implemented and tested; maps are drafts awaiting owner confirmation |
| Question bank | questions (origin, rights, workflow, version, content hash), options, answers, explanations, topics, track map; publication needs independent approvals (two for AI-generated) | Implemented and tested (pgTAP 05, 08, 10) |
| Attempts | marking schemes, attempts frozen at start, idempotent responses, server-side grading against reviewed keys, review screen | Implemented and tested locally (M5) |
| Analytics | per-track analysis, weakness detection, confirmed vs preliminary | Implemented and tested locally (M6); thresholds provisional |
| Content / sources | `sources` (tier, material), `licences` with per-use permissions, `source_documents` (sha256 unique, private storage path), `source_segments` (extraction output, chapter mapping), `segments_for_use()` rights filter | Implemented and tested (pgTAP 07, 08, 11). No upload UI, no storage bucket, no intake review state |
| Exam source registry | `content/registry/exam_sources.yaml`, quarantine copies in the project folder | Inventory only (PRs 28–30) |
| Knowledge Layer | `knowledge/*.yaml` canonical, DB mirror, integrity checker | Implemented and tested; 0 of 115 entries approved |
| Engine | EIE-01 to EIE-06 under `src/server/engine/`, QR contract, evaluation scripts | Implemented and tested on development sets; **no release gate met** |
| Reviewer infrastructure | `src/server/review/`, file store outside the repo, CLI | Implemented (PR 27); no reviewers appointed |
| Audit | append-only `audit_log`; no read path for anyone but the service role | Implemented |
| Feature flags | `feature_flags` (ads.enabled off, content.fixtures_visible) | Implemented; no UI |
| Tests | Vitest unit + integration, pgTAP 01–12, Playwright e2e (auth, curriculum, practice, journey) | Run in CI |

### 1.2 How the Phase 1 engine connects to the website today

Only in two places, both server-side: question placement suggestions
(`src/server/questions/placement.ts`) and weakness analysis
(`src/server/analytics/analytics-service.ts`), plus one internal route
(`/api/v1/engine/classify`). Students are graded by human-reviewed keys,
never by the engine. Everything else (solve, verify, explain, complexity)
runs only in tests and evaluation scripts. This is correct for now: no
engine capability has met its gate.

### 1.3 Gaps the owner's request exposes

1. **No admin surface at all.** Every admin operation today is the service
   role or SQL.
2. **No admin read path** to the audit log, aggregates or student overviews,
   and no audited access pattern for student data.
3. **Registration was not gated.** Closed on 2026-12-05 at the owner's
   request (see §1 Auth row); reopening needs the security review and the
   owner's approval.
4. **Tracks are rows with a name.** No status (planned / internal / active),
   no versioned configuration, so "do not activate all tracks prematurely"
   cannot be expressed. All four rows are `is_active = true`.
5. **No class 8**, while the owner's scope names CBSE 8–12 (the 0.5-B
   decision is CBSE 11–12).
6. **No upload path**: no storage bucket, no intake state between "file
   arrived" and "rights cleared", no provenance class for the owner's four
   source categories, no document versioning beyond the unique sha256.
7. **No synthetic-data marker**: nothing stops synthetic accounts being
   counted as real students.
8. **Design**: a single narrow column with underlined links. Fine for
   development, not the product the owner describes.

### 1.4 What the audit says to preserve

One engine (`src/server/engine/`), per-track data via mapping tables, the
Knowledge Layer as files plus mirror, RLS on every user table,
`src/server/` as the only place business logic lives, the content rights
gate (`source_permits`, `segments_for_use`), independent approvals for
publication, the append-only audit log. Nothing below replaces any of
these; the platform is new surfaces over them.

---

## 2. Product architecture

### 2.1 One application, three surfaces

One Next.js app, one service layer, one database. The surfaces are route
groups with their own layout, navigation and guard:

| Surface | Routes | Who | Guard |
|---|---|---|---|
| Public | `/`, `/login`, `/curriculum` (read-only syllabus; route group `(public)`) | Anyone | None; no user data |
| Student app | `/dashboard`, `/practice`, `/attempts/*` and later `/progress`, `/mocks` (route group `(student)`; URLs unchanged so links keep working) | Signed-in users | Page guard + RLS |
| Admin control centre | `/admin/**` | Users holding at least one staff role | Layout guard **and** a permission check in every service call **and** RLS |

Admin and student share the design system, components and service layer;
they never share a layout or navigation. A staff member who is also a
student switches surfaces explicitly. No admin page is reachable through
the student navigation and no admin data is ever rendered in a student
route.

**Why one app, not two:** the service layer is the only place business logic
lives (CLAUDE.md §7), so two apps would either duplicate it or need an API
between them. One app keeps one deploy unit and zero extra cost. The admin
surface can be split into its own deploy later if a measured need appears.

### 2.2 Admin control centre: information architecture

Left sidebar, grouped; each item needs a permission (§3.3). Items whose
feature is blocked are shown disabled with the reason, never hidden, so the
owner sees what is waiting.

```
Overview                      platform stats, activity, exam usage, coverage, engine status, health
Knowledge
  Library (uploads)           upload, classify, versions, extraction, duplicates, review queue
  Curriculum                  subjects, chapters, topics, syllabus versions per track
  Knowledge Layer             entries by store and status, coverage per track, provenance
  Sources & licences          provenance, tiers, per-use permissions
Questions
  Question bank               list/filter by exam, class, subject, chapter, type, difficulty, state
  Editor                      create/edit draft versions, options, keys, explanations
  Review queue                independent approvals, verification results (labelled), visibility
Examinations                  tracks, status (planned / internal / active), configuration versions
Students                      accounts (synthetic marked), preferences, progress, access
Engine                        per-capability status and gates, evaluation runs, KL coverage, abstentions
Configuration                 branding, navigation, feature controls, platform settings
Audit log                     every admin write, filterable
```

**Overview** shows only real counts from the database or committed
evaluation results. Empty states say so ("No student activity yet");
synthetic accounts are excluded unless the "include synthetic data" toggle
is on, and then every figure is labelled synthetic.

**Engine monitoring** reads committed evaluation results
(`eval/engine/results/latest.json`, `docs/phase1/*` figures through a
generated JSON, never hand-typed) and the Knowledge Layer files. It shows
each capability's gate, the last measured value, whether the set was
human-reviewed (today: none) and "Gate not met" in plain words. It never
shows a development-set number as if it were evidence.

### 2.3 Student experience: information architecture

Designed around a learning loop, not a question list:

```
Onboarding  ─► choose track ─► class ─► subjects ─► goal (target year, weekly time)
     │
     ▼
Home (Today)      next suggested activity*, streak of study days, recent attempts, progress ring per subject
Learn             track ─► subject ─► chapter ─► topics, with progress per chapter
                  chapter page: overview, learning material**, practice set, topic test
Practice          chosen by student: chapter / topic / mixed; instant feedback after each answer
Tests             topic tests (exists as exam mode); full-length mocks**
Review            per attempt: answers, reviewed key, explanation (human-reviewed only)
Progress          per subject and chapter: attempts, accuracy, confirmed vs preliminary, weak areas
Profile           account, tracks, class, goals, privacy
```

\* Until recommendations are unblocked, "next activity" is a rule the
student can see ("continue chapter X", "you haven't practised Y"), not a
personalised model. \*\* Blocked items: see §6.

Every screen has an honest empty state. Analytics show confirmed and
preliminary results separately (owner rule, 2026-11-29). Ads, when the
flag is ever turned on, appear only on Home and Learn browsing, never in
practice, tests, mocks, review or lessons (CLAUDE.md §5.10).

### 2.4 Design language

"Serious learning and intelligence product", not a school ERP:

- **Tokens**: a deep indigo/ink primary, a calm neutral scale, one accent
  for progress, semantic colours for verified / unverified / draft /
  blocked. Every pair meets WCAG AA; the token file states each contrast
  ratio and a unit test checks them.
- **Type**: system font stack (no web-font download, no external request,
  no cost), a tight scale (12/14/16/20/24/32), tabular numerals for data.
- **Layout**: app shell with collapsible sidebar on desktop, bottom tab bar
  on mobile for students; content max width 1200 px for admin tables,
  760 px for reading.
- **Components** (no new dependency): AppShell, Sidebar, PageHeader,
  StatTile (value, label, source, empty state), DataTable (sortable,
  keyboard accessible), StatusBadge (one vocabulary for content and engine
  status), ProgressRing/Bar (SVG, labelled), EmptyState, Tabs, Dialog
  (native `<dialog>`), Form fields.
- **Honesty in the UI**: one `StatusBadge` vocabulary everywhere: Draft,
  In review, Approved, Published, Unverified, Abstained, Gate not met,
  Synthetic, Blocked (with reason).
- Same components and tokens for both surfaces; the admin uses a denser
  density setting and a darker sidebar so a staff member always knows
  which surface they are in.

---

## 3. Database and permission design

### 3.1 Roles

Keep the existing `app_role` enum and add two roles:

| Role | Purpose | New? |
|---|---|---|
| student | learner | exists |
| contributor | drafts questions/explanations | exists |
| reviewer / senior_reviewer | independent approvals, scoped by subject and track | exists |
| rights_manager | sources, licences, tiers | exists |
| content_admin | curriculum, question bank workflow, uploads | exists |
| support | read student account status, reset access; no content writes, no PII export | **new** |
| analyst | read aggregates and engine evaluation; no individual student data | **new** |
| super_admin | the owner: everything, including role grants and configuration | exists |

The owner is `super_admin`. **Owner rule kept:** the owner never counts as
one of the two independent reviewers (enforced in the approval functions,
§3.4).

### 3.2 Permissions

Roles map to named permissions in one place in code
(`src/server/authz/permissions.ts`) and the same mapping in SQL helpers
(`private.has_permission(text)`), with a test that the two agree.
Permissions, not roles, are what pages and services check:

```
admin.access            overview.read            audit.read
students.read_summary   students.read_detail     students.manage_access
curriculum.manage       knowledge.read
uploads.create          uploads.classify         uploads.review
rights.manage           questions.edit           questions.review
questions.publish       exams.read               exams.configure*
engine.read             settings.manage          roles.manage
```

\* `exams.configure` (ADR-033, accepted with conditions 2026-12-05) drafts, validates and publishes configuration versions and disables tracks; it can never make a track `active` by itself (activation is a separate owner action).

Three layers check every admin read and write: the page guard
(`guardAdminPage`, before any data is read), the service function (typed
`forbidden` result), and RLS or a permission-checking function in the
database. The UI hiding a button is never the control. There is no
`knowledge.manage`: the app never writes Knowledge Layer entries
(ADR-031). Audit rows about people (role grants, student records) are
returned only to `roles.manage` holders.

### 3.3 Student data isolation

- Students read and write only their own rows (exists).
- **Staff never read student tables directly.** Admin views of students go
  through `security definer` functions in `private`, exposed as RPCs that
  (1) check the permission, (2) return the minimum columns, (3) write an
  `audit_log` row for every individual-student read (`students.view`).
- `students.read_summary` and `overview.read` return aggregates only.
  Real-student figures count distinct students, never attempts. A cell of
  1–4 real students is hidden; when exactly one cell of a row is hidden,
  the next-smallest is hidden too, and the real-student total is hidden
  while any track cell is, so a hidden figure cannot be recovered by
  subtraction (PF-2, `private.suppress_cells`). Live figures can still
  move by one between two loads; that residual risk is accepted in
  ADR-034 while no real students exist and is revisited before any are
  admitted.
- `students.read_detail` (super_admin, support) shows one student's
  account, preferences and progress; date of birth is shown as "minor /
  adult", never the date.
- No export of student data from the admin surface in this stage.
- `profiles.is_synthetic boolean`: set once at sign-up by
  `private.handle_new_user` when the email is on a reserved domain
  (`synthetic.eie.invalid` for demo accounts, `example.test` for test
  accounts); never client-writable. Synthetic accounts are counted apart
  from real ones in every aggregate, staff included, and labelled.
  Unconfirmed sign-ups are not counted as students.

### 3.4 New and changed tables (proposed migrations)

All with RLS in the same migration, explicit grants, pgTAP tests, and
`docs/DATABASE_SCHEMA.md` updated.

**A. Platform foundation (authorised)**

| Object | Purpose |
|---|---|
| `app_role` + `support`, `analyst` | §3.1 |
| `private.has_permission(text)`, `private.role_permissions` (static mapping) | §3.2 |
| `profiles.is_synthetic` | §3.3 (built in PF-2: set at sign-up from the reserved domains `synthetic.eie.invalid` and `example.test`) |
| `classes` + level `8` | Reference row only; offering CBSE class 8 to students is BLOCKED (§6) |
| `platform_settings` (key, value jsonb, version, updated_by) with history table | Branding, navigation labels, contact text; validated by Zod per key; audited |
| Audit read policy | `audit.read` may select `audit_log` |
| `admin_*` RPCs | Overview aggregates, student summary/detail (audited), content coverage |
| `auth.registration` flag | `closed` (default) / `invite_only`; `open` not offered (§6) |
| `invitations` (email hash, role, track, expires, used_at, created_by) | Invite-only sign-up for synthetic and, later, approved testers |

**B. Manual material ingestion (authorised; §5)**

| Object | Purpose |
|---|---|
| Storage bucket `intake` (private, PDF/text only, 50 MB) | Uploaded files; no public URL; signed URLs to staff only |
| `provenance_class` enum: `official`, `third_party_verified`, `third_party_unverified`, `owner_supplied_pending` | The owner's four categories |
| `material_uploads` | One row per uploaded file: who, when, original filename, sha256, size, mime, provenance class, claimed source, publication date, claimed licence text, `intake_status` |
| `material_upload_classification` | Track(s), class, subject, chapter mapping, material type; each row versioned, by whom |
| `source_document_versions` | Links successive uploads of the same work (`supersedes_id`), so a new edition is a new version, never an overwrite |
| `extraction_runs` | Extractor version, settings, status, segment count, per document version |
| `segment_duplicates` | Exact (same `content_hash`) and near duplicates (shingle similarity ≥ threshold) across documents and against the question bank |
| `content_approvals` | Approvals bound to (entity, entity_id, **content_hash**, version); unique per approver; owner excluded from the count; a changed hash invalidates earlier approvals |

`intake_status`: `uploaded → awaiting_rights → rights_recorded → extracted
→ in_review → reviewed` (or `rejected`, `withdrawn`). **There is no status
that means "in the Knowledge Layer".**

**C. Exam configuration (ADR-033, accepted with conditions 2026-12-05)**

`exam_track_status` (`planned`, `internal`, `beta`, `active`, `retired`) on
`exam_tracks`, and versioned `exam_configurations` (formats, answer rules,
marking scheme reference, release flags). The owner's seven conditions
(ADR-033) apply: versions immutable once published, every change audited,
`exams.configure` only, validation before save, configuration is data the
engine reads and cannot alter its reasoning, tracks can be disabled, and no
configuration or track is activated automatically. CBSE 8–10 may be
configured but not activated; CBSE requirements, NCERT materials and IIT
Foundation programmes stay distinct source kinds.

### 3.5 Scalability notes

Indexes on every foreign key and on the admin filters (track, subject,
chapter, workflow state, created_at); keyset pagination in admin tables;
aggregates by SQL functions, materialised only when a measurement shows the
need (CLAUDE.md §5.7). No capacity claim is made.

---

## 4. Integration plan with the EIE engine

Unchanged principle from `ENGINE_INTEGRATION.md`: one engine, per-track
configuration, suggestions until gated, students graded by reviewed keys.

| Platform surface | Engine use | When |
|---|---|---|
| Admin › Engine | Reads evaluation results and KL files; no engine call at request time | PF-2 (authorised: read-only) |
| Admin › Question editor | "Analyse" button calls the engine service on a draft: format, quantities, placement suggestion, solution, verdict, complexity — every field labelled *suggestion, gate not met* | After the engine service (ENGINE_INTEGRATION §9 step 1) — authorised as internal |
| Admin › Library | Classifier suggests chapter for extracted segments (`mapping = 'suggested'`), a person confirms | PF-4 |
| Student › Practice/Review | Human-reviewed keys and explanations only | Now |
| Student › engine solutions, "verified", explanations, difficulty, recommendations | — | **BLOCKED** until per-capability gates are met on human-reviewed sets and the owner switches the per-track flag |

The engine service is to be called only from `src/server/` modules; no
route or component should import `src/server/engine/` directly. (Corrected
2026-12-09: today the lint rule only forces imports through the entry
point `@/server/engine`, and `/api/v1/engine/classify` imports it from a
route. Narrowing the rule is part of the engine service work.)
Engine and platform stay independently testable: the engine keeps its own
unit tests and evaluation scripts with no database; platform services take
the engine as an injected interface so their tests can use a stub.

---

## 5. Manual material ingestion workflow

```
upload ─► hash + duplicate check ─► classify (provenance class, track, class, subject, chapter)
       ─► rights record (rights manager) ─► extract (versioned run) ─► segment duplicates
       ─► review queue (segments, mappings) ─► two independent approvals of the exact version
       ─► available for the uses its licence permits ─► (KL promotion: BLOCKED)
```

1. **Upload** (admin › Library). The browser sends the file straight to the
   private `intake` bucket on a one-time signed URL issued after a
   permission check; the server then re-hashes the stored bytes and checks
   the type from magic bytes, not the extension (built, PR 39). An
   identical file (same sha256) is refused and links to the existing
   record. Status `uploaded`.
2. **Classify.** The uploader records provenance class, claimed source,
   publication date, track(s), class, subject and optional chapter. Each
   change is a new classification row (history kept).
3. **Rights.** Nothing is extracted until a rights manager records a
   licence on the source that permits `store` (the existing
   `guard_document_store` rule). Owner-supplied material defaults to
   `owner_supplied_pending` and tier `restricted`. "Publicly accessible"
   never implies reusable; third-party material without a licence stays
   `awaiting_rights`, and that is a valid resting state.
4. **Extract.** The existing open-source extraction pipeline
   (`src/server/content/extract/`) runs as a recorded extraction run
   (`material_extraction_runs`, built in the second slice; no OCR in the app);
   segments land in `source_segments` with content hashes. Text-only
   (owner decision B1); scanned PDFs are marked `needs_ocr`.
5. **Duplicates.** Exact duplicates by hash; near duplicates by shingle
   similarity against other documents and against the question bank.
   Shown to the reviewer, never auto-merged.
6. **Review.** Segments and chapter mappings enter the review queue.
   Where an approval is required, two independent people approve **the
   exact content hash**; editing a segment creates a new version and voids
   earlier approvals. The uploader, the extractor and the owner do not count
   (the owner's accounts must be listed in `private.owner_accounts`). (Built
   2026-12-05 as `material_upload_reviews` per upload, bound to a version
   hash over all segments; segment editing and versions come later.)
7. **Uses.** An approved segment is available only for the uses its
   licence permits, through `segments_for_use()` (exists).
8. **Knowledge Layer promotion: BLOCKED** on the Knowledge Layer licence
   decision. Uploading, extracting or approving a document never creates
   or approves a Knowledge Layer entry; a test asserts that no intake path
   writes to `knowledge_entries`.

Missing-material reports come from the exam source registry thread; the
Library links to them rather than duplicating them.

---

## 6. Development milestones, dependencies and blocked features

### 6.1 Milestones (platform track, "PF")

Each is one or more internal PRs with tests, merged under the standing
authorization only when its seven conditions hold.

| # | Milestone | Depends on | Authorised now |
|---|---|---|---|
| PF-0 | This design + ADR-033/034 (Proposed) | — | Yes |
| PF-1 | Design system + app shells: tokens, components, student and `/admin` layouts (route groups, URLs unchanged), contrast tests, e2e | PF-0 | Yes |
| PF-2 | Admin access + read-only admin: permissions module and SQL mirror, `support`/`analyst` roles, audit read, overview aggregates (real data, synthetic excluded), Examinations (read-only), Knowledge Layer coverage, Engine monitoring from committed results, Audit log | PF-1 | Yes |
| PF-3 | Synthetic data and closed registration: `is_synthetic`, reserved domain, local-only seed of synthetic students and attempts, `auth.registration` flag default `closed`, invite-only sign-up, auth/security implementation plan for real users (document) | PF-2 | Yes (synthetic only; no real users) |
| PF-4 | Manual material ingestion (§5) except KL promotion | PF-2 | Yes |
| PF-5 | Question management: list/filter, editor for draft versions, review queue with exact-version approvals, visibility; engine "Analyse" once the engine service exists | PF-2, engine service | Yes (suggestions labelled) |
| PF-6 | Curriculum management UI (subjects, chapters, topics, syllabus versions; drafts stay drafts) | PF-2 | Yes |
| PF-7 | Student experience: onboarding, Home, Learn browse, practice and topic tests on existing attempts, review, Progress — on synthetic accounts | PF-1, PF-3 | Yes |
| PF-8 | Platform configuration: branding, navigation labels, feature controls (flags), settings history | PF-2 | Yes |
| PF-9 | Student management: summary and audited detail views, access management (disable, reset) | PF-3 | Yes, synthetic only |

Order: PF-1 → PF-2 → PF-3 → (PF-4, PF-7 in parallel) → PF-5 → PF-6 →
PF-8 → PF-9.

### 6.2 Features blocked by pending decisions

| Feature | Blocked by | What unblocks it |
|---|---|---|
| Making a track or class level `active` for students | ADR-033 condition 7: no automatic activation | Owner activates each track explicitly |
| Offering CBSE classes 8–10 to students | Long-term scope approved 2026-12-05, configuration only; no verified class 8–10 content | Verified content and the owner's activation |
| JEE Advanced track for students | No confirmed syllabus map (documents now registered, map not built) | Owner confirms the map |
| Promoting uploaded or approved material into the Knowledge Layer; showing KL content to students | Knowledge Layer licence decision | Owner accepts the licence |
| Showing "verified" to anyone outside the internal reviewer view | ADR-032 / verification architecture, EIE-04 gate | Owner decision + gate met |
| Engine solutions, explanations, difficulty labels shown to students | EIE-03/04/05/06 gates on human-reviewed sets; reviewer appointments | Gates met per track + owner flag |
| Automatic chapter placement | EIE-02 gate | Gate met |
| EIE-01 parse used without human confirmation | EIE-01 conventions decision + gate | Owner decision + gate |
| Personalised recommendations and adaptive practice | EIE-06 gate, calibrated difficulty from real responses, evaluation design | Owner decision after data exist |
| AI tutor, any hosted model, AI question generation for students | G-2 | Owner decision |
| Calculus coverage via an external CAS | ADR-029 | Owner decision |
| Full-length mock examinations | Confirmed exam patterns and marking schemes per track (from official documents, owner-confirmed) and ADR-033; enough reviewed questions per pattern | Owner confirms patterns; content exists |
| Learning material pages (lessons) | Content: no reviewed lesson content exists; KL licence for KL-derived text | Reviewed content + licence |
| Real student accounts, public registration, any hosted deploy | Owner approval; auth/security plan (PF-3 document); DPDP consent and parental consent flow for minors | Owner approves the plan |
| Google sign-in | Owner's Google Cloud OAuth client | Owner supplies it |
| Ads | `ads.enabled` off; ads module not built | Owner decision (placement rules already fixed) |

### 6.3 What "done" means for each milestone

Typecheck, lint, unit tests, pgTAP for every migration, Playwright e2e on
mobile and desktop for new pages (keyboard, labels, contrast, empty
states, no ads), `npm run check:quick` green, independent code review,
docs updated (`PROGRESS.md`, `DATABASE_SCHEMA.md`, `SECURITY.md` as
relevant). A working page is evidence that the page works, never that the
content on it is educationally correct.
