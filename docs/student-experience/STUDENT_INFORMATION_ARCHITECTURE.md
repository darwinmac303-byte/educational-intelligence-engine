# Student information architecture

**Status: PROPOSAL.** Routes marked *existing* are in `src/app` on
`main` at `a45146f`; every other route is proposed and does not exist.
Capability classes A–F and readiness codes R1–R7 are defined in
`STUDENT_PRODUCT_VISION.md` §1 and `IMPLEMENTATION_READINESS.md` §1.

## 1. Organising model

### 1.1 The study context

The student always studies inside **one study context** and switches
explicitly. Nothing is aggregated across contexts. **A context is one row
of the existing `student_track_enrollments` table** (unique per student
and track), so the model needs no new table:

- **JEE Main, JEE Advanced, NEET-UG:** the context is the track alone.
  The profile class (11, 12, dropper) is used only to tag chapters by
  syllabus class where the syllabus records it; it does not create a
  separate context.
- **CBSE:** the context is CBSE **plus the profile class**
  (`profiles.class_level`). A student has at most one CBSE context; its
  class follows the profile. Changing class (e.g. 11 → 12) re-scopes the
  CBSE context; past attempts stay visible in History under their
  original class and syllabus version, and are never counted toward the
  new class. A dropper has no CBSE context.
- **Limit:** at most four contexts, one per track, enforced by the
  existing `unique (user_id, track_id)` constraint.
- **Current context:** the existing `is_primary` flag (at most one per
  student, already enforced by a unique index). No migration needed.

| Context slug (URL) | Track code (DB) | Class source | Status today |
|---|---|---|---|
| `cbse-12`, `cbse-11` | `CBSE` | profile class | Draft syllabus CBSE 2026-27; track not active |
| `cbse-10`, `cbse-9`, `cbse-8` | `CBSE` | profile class | Long-term scope, **configuration only, not activated**; no content; class 8 missing from `public.classes` (added only when the owner activates CBSE 8–10) |
| `jee-main` | `JEE_MAIN` | — | Draft syllabus 2027; not active |
| `jee-advanced` | `JEE_ADV` | — | Syllabus map not built; no questions |
| `neet-ug` | `NEET_UG` | — | Draft syllabus 2026; not active |

The slug is a UI mapping in `src/lib` to the existing track codes and
the profile class; a CBSE slug whose class differs from the profile class
redirects to the current one.

### 1.2 Content hierarchy

```
Exam track ── (CBSE only) Class ── Subject ── Unit* ── Chapter ── Topic ── Learning item
                                                                         ├─ Notes (reviewed only)
                                                                         ├─ Worked examples (reviewed only)
                                                                         ├─ Formula sheet (chapter level)
                                                                         └─ Practice set / topic test
```

\* Units exist in `syllabus_units` and are shown as grouping headers, not
as a navigation level, to keep depth at most four taps from Home.

Relationships that already exist in the schema: `subjects`, `chapters`,
`topics` (shared catalogue); `syllabus_versions` and `syllabus_units`
(per track); `chapter_track_map` and `topic_track_map` (explicit track
membership); `question_track_map` (per-track difficulty). **A chapter that
appears in two tracks is linked explicitly via the mapping tables and is
displayed separately in each track**, with that track's syllabus version,
weight and sources. Progress for that chapter is computed per track from
attempts that belong to that track (attempts already carry `track_id`).

### 1.3 Subject sets per track

| Context | Subjects shown | Chosen by student? |
|---|---|---|
| JEE Main / JEE Advanced | Physics, Chemistry, Mathematics | No (fixed by exam) |
| NEET-UG | Physics, Chemistry, Biology (Botany, Zoology as Biology sections) | No |
| CBSE 11–12 | All subjects mapped in the draft syllabus (Physics, Chemistry, Mathematics, Biology: theory only, owner decision B2). Choosing a subset is deferred to Stage 7 (needs a preferences table) | Later (Stage 7) |
| CBSE 8–10 | Mathematics, Science (when ever activated) | Fixed |

## 2. Navigation

### 2.1 Primary navigation (signed-in student)

| Item | Desktop (left rail) | Mobile (bottom bar) | Route | Class today |
|---|---|---|---|---|
| Home | ✓ | ✓ | `/dashboard` (existing URL, label "Home") | C |
| Learn | ✓ | ✓ | `/learn/[context]` | D (data B) |
| Practice | ✓ | ✓ | `/practice` (existing) | B |
| Tests | ✓ | ✓ | `/tests` | C (timed tests B; mocks F) |
| Progress | ✓ | ✓ | `/progress/[context]` | D (analytics A/B) |
| Revise | ✓ | in Practice and Progress | `/revise` | D |
| History | ✓ (secondary) | in Progress | `/history` | D (data A/B) |

Top bar (all sizes): **study-context switcher** (left, shows e.g. "JEE
Main ▾"), search (deferred), account menu (Profile & settings, Sign out).
Mobile bottom bar holds five items (Home, Learn, Practice, Tests,
Progress); Revise and History are reachable from Practice and Progress
headers. The existing student nav (`src/app/student-nav.ts`) shows Home,
Syllabus, Practice, Progress (planned), Mock exams (blocked); the
proposal renames *Syllabus* → *Learn* for signed-in students and folds
*Mock exams* into *Tests*.

**Exam focus mode:** inside an attempt in exam mode
(`/attempts/[id]` with `mode=exam`) all navigation, the context switcher
and the account menu are hidden; only the exam header, palette and
question are shown. Leaving requires an explicit "Exit test" confirmation
(the timer continues on the server).

### 2.2 Breadcrumbs

Learn and Progress pages show a breadcrumb under the page title:
`JEE Main › Physics › Kinematics › Projectile motion`. The context segment
opens the context switcher. On mobile the breadcrumb collapses to a single
"‹ Physics" back link.

## 3. Route map

### 3.1 Public (signed out)

| Route | Purpose | Status |
|---|---|---|
| `/` | Landing (S-01) | Existing (A) |
| `/login` | Sign in (S-02; email/password; Google when configured) | Existing (A; Google F) |
| `/signup` | (S-02) Closed-registration notice + invite code entry when PF-3 invite path exists | Proposed (F) |
| `/reset-password`, `/reset-password/confirm` | Password recovery via Supabase Auth email (S-03) | Proposed (D) |
| `/curriculum`, `/curriculum/[track]` | Public draft syllabus browse | Existing (B) |
| `/auth/callback`, `/auth/signout` | Auth handlers | Existing (A) |

### 3.2 Signed-in student

| Route | Screen | Spec | Status |
|---|---|---|---|
| `/onboarding` | First-run setup (steps in one route, `?step=`) | S-04 | Proposed (D) |
| `/dashboard` | Home | S-05 | Existing URL, redesigned (C) |
| `/learn` | Redirect to `/learn/[current context]` | — | Proposed |
| `/learn/[context]` | Learn hub: subjects in context | S-06 | Proposed (D, data B) |
| `/learn/[context]/[subject]` | Subject page: units and chapters | S-07 | Proposed |
| `/learn/[context]/[subject]/[chapter]` | Chapter page | S-08 | Proposed |
| `/learn/[context]/[subject]/[chapter]/[topic]` | Topic page / reader | S-09 | Proposed (content F) |
| `/learn/[context]/[subject]/[chapter]/formulas` | Chapter formula sheet | S-10 | Proposed (content F) |
| `/practice` | Practice hub | S-11 | Existing URL, redesigned (B) |
| `/practice/new` | Custom practice builder | S-12 | Proposed (D) |
| `/attempts/[id]` | Practice runner **or** exam interface, by attempt mode | S-13 / S-17 | Existing (B), redesigned |
| `/attempts/[id]?view=paper` | NEET paper-style view of an exam attempt | S-18 | Proposed (D) |
| `/attempts/[id]/summary` | Practice session summary | S-14 | Proposed |
| `/attempts/[id]/result` | Test result | S-19 | Proposed (today shown inline) |
| `/attempts/[id]/review` | Answer review (practice and tests) | S-20 | Proposed (data B) |
| `/tests` | Tests hub: topic/chapter tests, mocks | S-15 | Proposed |
| `/tests/[testKey]` | Test instructions and start | S-16 | Proposed |
| `/progress` | Redirect to `/progress/[current context]` | — | Proposed |
| `/progress/[context]` | Progress overview | S-21 | Proposed (data A/B) |
| `/progress/[context]/[subject]` | Subject progress with chapter evidence | S-22 | Proposed |
| `/revise` | Mistakes and bookmarks (`?tab=mistakes|saved`) | S-23 | Proposed (D) |
| `/history` | All attempts, filterable | S-24 | Proposed (data A) |
| `/settings` | Profile (account) | S-25 | Proposed (D) |
| `/settings/exams` | Exam tracks, class, subjects | S-26 | Proposed (C) |
| `/settings/study` | Weekly target, target year, practice defaults | S-25 | Proposed |
| `/settings/notifications` | Notification preferences (in-app only initially) | S-25 | Proposed (F for email/push) |
| `/settings/privacy` | Data, consent, download/delete requests | S-25 | Proposed (F: policy) |
| `/settings/security` | Password, sessions, sign-in methods | S-25 | Proposed |
| `/settings/appearance` | Theme (light/dark/system), text size, reduced motion | S-25 | Proposed |
| `not-found`, `error`, offline banner, resume prompt | System states | S-27 | Partly existing (Next defaults) |

**URL rules.** Use the existing `code` columns directly where they are
already lowercase slugs (subjects `physics`; chapters such as
`cbse-phy-12-c01` in the draft CBSE seed); a small mapping in `src/lib`
covers contexts. Old URLs keep
working: `/dashboard`, `/practice`, `/attempts/[id]` are unchanged.
`/tests/[testKey]` is a test definition key (topic test template or a
published exam configuration), not an attempt id.

### 3.3 Admin

Unchanged (`/admin/*`). Students never see admin navigation; the admin
surface uses its existing darker rail (PF-1).

## 4. Page relationships

```mermaid
flowchart LR
  Home[/dashboard Home/] -->|Continue| Chapter
  Home --> Learn[/learn/:ctx/]
  Learn --> Subject[/learn/:ctx/:subject/]
  Subject --> Chapter[/learn/:ctx/:subject/:chapter/]
  Chapter --> Topic[/…/:chapter/:topic/]
  Chapter --> Formulas[/…/:chapter/formulas/]
  Chapter -->|Practise chapter| Attempt[/attempts/:id/]
  Chapter -->|Chapter test| TestInfo[/tests/:testKey/]
  Practice[/practice/] --> Builder[/practice/new/]
  Builder --> Attempt
  Tests[/tests/] --> TestInfo --> Attempt
  Attempt -->|practice ends| Summary[/attempts/:id/summary/]
  Attempt -->|exam submitted| Result[/attempts/:id/result/]
  Summary --> Review[/attempts/:id/review/]
  Result --> Review
  Review -->|wrong answers| Revise[/revise/]
  Progress[/progress/:ctx/] --> SubjProg[/progress/:ctx/:subject/]
  SubjProg -->|chapter| Chapter
  Revise --> Attempt
  Home --> Progress
```

## 5. Multiple tracks

- A student can hold up to **four contexts**, one per track (§1.1); the
  existing schema already enforces this.
- The **current context** is the enrolment flagged `is_primary`, so it
  follows the student across devices; it defaults to the first context
  chosen at onboarding.
- Whether a shared chapter's evidence may count in two tracks is an owner
  decision (DD-O7); the default is **no**.
- Home, Learn, Practice, Tests and Progress all read the current context.
  History and Revise show all contexts with a context filter and a
  context label on every row.
- Adding or removing a context happens in `/settings/exams`; removing one
  **hides** it but never deletes attempts (deletion is a separate privacy
  request).
- Only contexts whose track (and class) the owner has activated are
  offered (ADR-033 condition 7). Until then, only synthetic and staff
  accounts see any context.

## 6. Search (deferred)

Search across chapters and topics is useful but not needed for the first
release (small catalogue; hierarchy is four levels). When built, use
Postgres full-text search on the existing catalogue, not embeddings
(ADR-028 deferred). Recorded as DD-R5.
