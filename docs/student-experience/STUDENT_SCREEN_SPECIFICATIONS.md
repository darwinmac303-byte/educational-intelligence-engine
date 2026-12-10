# Student screen specifications

**Status: PROPOSAL.** 27 screens. Each lists purpose, target student,
layout, components, actions, data, loading/empty/error states, mobile
behaviour, accessibility, existing backend dependencies and whether it can
be implemented now. Capability classes (A–F) are defined in
`STUDENT_PRODUCT_VISION.md` §1; readiness codes (R1–R7) in
`IMPLEMENTATION_READINESS.md` §1:

R1 ready with existing capabilities · R2 frontend only · R3 existing API
integration · R4 backend changes · R5 content authoring · R6 validated
engine integration · R7 blocked by legal, security or owner decisions.

All example values in this document are **synthetic, for design only**.
**Ads.** No screen in Stages 1–8 has an ad slot, and none reserves
space for one. The owner rule (ads only on dashboard and curriculum
browsing; never in lessons, practice, before full-length mocks or in
exams) marks S-05, S-06 and S-07 as the only *candidate* areas; the
specific slots, monetisation model and minors policy are unapproved
(DD-O5, DD-O6), and the ads module is not built (`ads.enabled` is off).

**Analytics tiers** (Confirmed, Preliminary, Unvalidated) and **EIE
practice format vs official pattern** are defined in
`STUDENT_PRODUCT_VISION.md` §1.1.

**Critical screens** S-17, S-05, S-13, S-08 and S-19 share one data
backbone: attempts and responses (`exam_attempts`, `attempt_responses`
via `/api/v1/attempts*`) and the per-track analysis
(`getTrackAnalysis`). Home, Chapter, Progress and the Result's chapter
rows all read the same `WeaknessReport` (`chapters[].items`,
`.sessions`, `.missing`), computed once per request, so no screen needs a
new aggregate.

| Id | Screen | Route | Can build now? | Readiness |
|---|---|---|---|---|
| S-01 | Landing | `/` | Yes (refresh) | R2 |
| S-02 | Sign in / sign up | `/login`, `/signup` | Sign-in yes; sign-up closed | R2 (+R7 Google, registration) |
| S-03 | Password reset | `/reset-password` | Yes | R4 (small) |
| S-04 | Onboarding | `/onboarding` | Yes (synthetic accounts) | R3 |
| S-05 | Home | `/dashboard` | Yes, with honest empty states | R3 |
| S-06 | Learn hub | `/learn/[context]` | Yes (draft data) | R3 |
| S-07 | Subject | `/learn/[context]/[subject]` | Yes (draft data) | R3 |
| S-08 | Chapter | `…/[chapter]` | Yes (Overview, practice, history); Notes/Formulas tabs empty | R3; content R5 + R7 |
| S-09 | Topic / reader | `…/[chapter]/[topic]` | Shell only | R5 + R7 |
| S-10 | Formula sheet | `…/[chapter]/formulas` | Shell only | R5 + R7 |
| S-11 | Practice hub | `/practice` | Yes | R3 |
| S-12 | Custom practice builder | `/practice/new` | Partly | R3 + R4 (topic, difficulty) |
| S-13 | Practice runner | `/attempts/[id]` (practice) | Yes | R2 + R3; maths Stage 8 |
| S-14 | Practice summary | `/attempts/[id]/summary` | Yes | R3 (retry from list R4) |
| S-15 | Tests hub | `/tests` | Yes (chapter tests); mocks blocked | R3; mocks R5 + R7 |
| S-16 | Test instructions | `/tests/[testKey]` | Yes (EIE practice format) | R3; official pattern R7 |
| S-17 | Exam interface (incl. submit dialog) | `/attempts/[id]` (exam) | Yes (EIE practice format) | R2 + R3; official sections R4 + R7 |
| S-18 | NEET paper-style mode | `/attempts/[id]?view=paper` | Yes (frontend) | R2 + R7 (pattern confirmation) |
| S-19 | Test result | `/attempts/[id]/result` | Yes | R3 |
| S-20 | Answer review | `/attempts/[id]/review` | Yes | R3; explanations R5/R6 |
| S-21 | Progress overview | `/progress/[context]` | Yes | R3 |
| S-22 | Subject progress | `/progress/[context]/[subject]` | Yes | R3 |
| S-23 | Revise | `/revise` | Mistakes yes; bookmarks need table | R4 |
| S-24 | History | `/history` | Yes | R3 |
| S-25 | Settings (profile, study, notifications, appearance, security, privacy) | `/settings/*` | Profile, appearance yes; rest needs one preferences migration | R2 + R3 + R4; privacy R7 |
| S-26 | Manage exams | `/settings/exams` | Yes (synthetic accounts) | R3; activation R7 |
| S-27 | System states (404, error, offline, resume, session expired) | global | Yes | R2 |

---

## S-01 Landing `/`

- **Purpose:** explain EIE in one screen; route to sign-in or the public syllabus.
- **Target:** prospective students and parents (signed out).
- **Layout:** header (logo, Syllabus, Sign in); hero with one sentence and two actions; three track rows (JEE Main, JEE Advanced, NEET-UG, CBSE) with *status* ("Syllabus draft, not open yet"); "How EIE is different" (exam fidelity, reviewed content, honest progress); footer.
- **Components:** Button, StatusBadge, row list.
- **Primary action:** Sign in. **Secondary:** Browse syllabus.
- **Data:** track list and status (`/api/v1/curriculum/tracks`, existing).
- **Loading:** static; tracks server-rendered. **Empty:** n/a. **Error:** tracks section shows "Syllabus list unavailable, try again".
- **Mobile:** single column; header collapses to menu.
- **Accessibility:** one `h1`; links descriptive; no autoplay.
- **Backend:** existing (A).
- **Now?** Yes, refresh of existing page — R2. No marketing claims (no student counts, results or testimonials: none exist).

## S-02 Sign in / sign up `/login`, `/signup`

- **Purpose:** authenticate; explain closed registration.
- **Target:** invited/synthetic accounts now; real students later.
- **Layout:** centred 400 px panel on canvas; EIE wordmark; email, password, "Forgot password?"; Google button **only when configured**; footer link to sign up.
- **Components:** Field, Button, Notice.
- **Primary:** Sign in. **Secondary:** Forgot password; Sign up (shows invite-only notice).
- **Data:** Supabase Auth via `src/server/auth` (existing); `auth.registration` flag.
- **Loading:** button spinner, fields disabled. **Empty:** n/a. **Error:** generic credential error; unverified email with resend; rate-limit message.
- **Mobile:** full width; `autocomplete="email"`, `current-password`.
- **Accessibility:** labels, errors linked with `aria-describedby`, password show/hide toggle with label.
- **Backend:** A (sign-in), F (Google client, registration, consent).
- **Now?** Sign-in redesign yes (R2); sign-up and Google R7.

## S-03 Password reset `/reset-password`

- **Purpose:** recover access.
- **Layout:** email field → "If an account exists, we sent a link"; confirm page sets new password with strength hint.
- **Data:** Supabase Auth `resetPasswordForEmail` + `updateUser` (not wired).
- **States:** loading on submit; error for expired link with "send a new link".
- **Accessibility:** same as S-02. **Mobile:** same.
- **Backend:** D — small server action + route; email delivery uses Supabase's built-in mailer locally (hosted email provider needed for real users: R7 cost/owner).
- **Now?** Yes on the local stack — R4 (small).

## S-04 Onboarding `/onboarding`

- **Purpose:** set the study context in under 90 seconds.
- **Target:** every account on first sign-in (synthetic accounts until real students are authorised).
- **Layout:** one column (max 560 px), step indicator "Step 1 of 3" (text, not dots only), large selectable rows; Back and Continue at bottom (sticky on mobile).
  1. *What are you preparing for?* Multi-select rows: JEE Main, JEE Advanced, NEET-UG, CBSE board exams. Only tracks open to the account (`private.track_open_to_me`) are selectable; others show "Not open yet". The first chosen becomes the current context (`is_primary`).
  2. *Which class are you in?* Options are the rows of `public.classes` (today 9–12 and "Finished class 12 (dropper)"). A dropper cannot choose CBSE. Skipped if only JEE Advanced is chosen.
  3. *(Optional)* *Target exam year* per track (`student_track_enrollments.target_year`) and *days a week you plan to study* (1–7, stored on this device until Stage 7). "Skip for now" equals Continue in prominence.
- **Primary:** Continue / Finish. **Secondary:** Back; Skip (step 3).
- **Data:** all existing: tracks open to the account, `profiles.class_level`, `student_track_enrollments` (`is_primary`, `target_year`), `profiles.onboarding_completed_at`.
- **Loading:** skeleton rows. **Empty:** no track open → honest screen (F2) with public syllabus link. **Error:** save failure keeps choices, retry.
- **Mobile:** one step per screen; sticky action bar.
- **Accessibility:** each step a `fieldset` with `legend`; focus moves to step heading on change; progress announced.
- **Deferred:** CBSE subject subset and server-side weekly target (Stage 7 migration); class 8 (with CBSE 8–10 activation, owner).
- **Now?** Yes on synthetic accounts — R3.

## S-05 Home `/dashboard` — critical screen

- **Purpose:** answer "What should I do next?" in the current context.
- **Target:** returning student; first-run student sees empty states.
- **Layout (≥ 1024, 8/4 grid; one level of cards):**
  - Header: greeting + **context switcher** ("NEET-UG ▾") + date.
  - **Next step card** (ochre leading bar, the only primary button on the page). Deterministic rule, first match wins: (1) an in-progress attempt in this context → "Resume — 1 h 12 min left" (exam) or "Resume — 6 of 10 answered" (practice); (2) the most recently practised chapter whose evidence is not yet confirmed → "Continue *Kinematics* practice (9 of 15 answers)"; (3) ≥ 5 unrevisited mistakes in this context (after Stage 6) → "Review 7 mistakes"; (4) otherwise "Choose a chapter to start" → Learn. A "Why this?" disclosure states the rule that fired.
  - **This week:** days with at least one answered question this week (Mon–Sun, Asia/Kolkata), shown as 7 labelled day marks and "3 of 5 days" (target from this device; without a target, "3 days this week"); questions answered this week. No streak, no loss message.
  - **Continue learning:** up to 3 most recent chapters as rows with evidence meter → S-08.
  - **Recent results:** last 3 submitted attempts → S-19 / S-14.
  - Side column: **Subjects** (coverage "12 of 31 chapters practised" per subject → S-07); **Shortcuts** (Custom practice, Tests, Revise).
  - **Insight row** only when `weakestChapters` is non-empty (confirmed tier): "Lowest accuracy with enough evidence: *Thermodynamics* (48 %, 32 answers, 4 sessions)". Preliminary results never appear on Home.
  - **Unvalidated banner** (one line) while the context's questions are synthetic or unreviewed.
- **Primary:** next-step button. **Secondary:** context switcher, shortcuts.
- **Data (all existing, one pass per request):** `listAttempts` (in-progress, recent); `getTrackAnalysis` for the current track (chapters, weakest, events with `answeredAt` for the week); syllabus chapter count for coverage. No new RPC.
- **Loading:** server-rendered; skeleton per section; next-step card first.
- **Empty (new student):** next step "Choose a chapter to start"; This week "Your week starts with your first practice"; Recent results "No tests yet — a 15-minute chapter test is a good start"; no insight row.
- **Error:** per-section error with retry; the rest renders.
- **Mobile:** next step, this week, continue learning, recent results, subjects, shortcuts; bottom tab bar.
- **Accessibility:** one `h1`; section headings; day marks have text ("Monday, studied"); every percentage has its n.
- **Ads:** none in Stages 1–8 (candidate area only, DD-O5).
- **Now?** Yes — R3.

## S-06 Learn hub `/learn/[context]`

- **Purpose:** enter the syllabus of the current context.
- **Layout:** title "Learn · JEE Main"; syllabus status line ("Syllabus: JEE Main 2027, draft — not yet confirmed"); subject rows with subject bar colour, chapters count, coverage "practised 4 of 28", Continue link.
- **Primary:** open subject. **Secondary:** view syllabus sources (links to public curriculum page).
- **Data:** `/api/v1/curriculum/tracks/[track]/syllabus` (B); coverage from `getTrackAnalysis().chapters` (existing).
- **Loading:** row skeletons. **Empty:** track without a syllabus map (JEE Advanced today): "The JEE Advanced syllabus map is being prepared. You can't practise this track yet." **Error:** retry.
- **Mobile:** rows full width.
- **Accessibility:** list semantics; coverage has text.
- **Ads:** none in Stages 1–8 (candidate area only, DD-O5).
- **Now?** Yes — R3.

## S-07 Subject `/learn/[context]/[subject]`

- **Purpose:** see all chapters of a subject, grouped by unit, with state.
- **Layout:** breadcrumb; title; unit headers; chapter rows: number, name, topics count, **evidence state** (Not started / Practising / Building evidence 9/15 / Enough evidence), class (11/12) tag for JEE/NEET where the syllabus records it; filter chips: All · Not started · In progress.
- **Primary:** open chapter. **Secondary:** Practise subject (mixed).
- **Data:** syllabus tree (B); per-chapter evidence from `getTrackAnalysis().chapters` (existing).
- **States:** as S-06; error per section.
- **Mobile:** chips scroll horizontally; rows stacked.
- **Accessibility:** filter chips are toggle buttons with `aria-pressed`.
- **Ads:** none in Stages 1–8 (candidate area only, DD-O5).
- **Now?** Yes — R3.

## S-08 Chapter `/learn/[context]/[subject]/[chapter]` — critical screen

- **Purpose:** the working page for one chapter: understand scope, practise, test, review.
- **Layout (≥ 1024, 8/4):** breadcrumb; title; syllabus line ("JEE Main 2027 syllabus · Draft — not yet confirmed" + source link). Tabs: **Overview** (topics from the draft syllabus, each with "answered n" from this student's responses), **Notes** and **Formula sheet** (show "Not available yet" until reviewed content exists; never KL drafts), **History** (this chapter's attempts). Sticky side panel: evidence meter ("9 of 15 answers · 2 of 3 sessions"); accuracy only when the chapter is confirmed, otherwise as *Preliminary* with its n; buttons **Practise chapter** (10 questions, primary), **Chapter test** (timed, → S-16), **Mistakes in this chapter (n)** (Stage 6).
- **Primary:** Practise chapter. **Secondary:** chapter test, mistakes, bookmark chapter (Stage 6).
- **Data (existing):** syllabus chapter (`/api/v1/curriculum/chapters/[code]`); chapter row from `getTrackAnalysis().chapters` (items, sessions, missing); `listAttempts` filtered by chapter; attempt start with the existing `chapter` filter. If too few questions exist, the start action returns its existing error, shown inline ("Only 3 questions are available for this chapter — start with 3?"); no availability RPC.
- **Empty:** no answers yet → evidence meter "0 of 15"; content tabs "Not available yet".
- **Error:** retry per panel.
- **Mobile:** side panel becomes a sticky bottom bar (Practise · Test); tabs scroll horizontally.
- **Accessibility:** tabs with roving focus; evidence meter as text.
- **Ads:** none.
- **Now?** Yes for Overview, practice, test and history — R3. Notes and formula sheet R5 + R7.

## S-09 Topic / reader `…/[chapter]/[topic]`

- **Purpose:** read reviewed learning material for one topic.
- **Layout:** 720 px serif reading column; topic title; status line (Approved v3 · reviewed by 2 reviewers · source); sections: Key ideas, Worked examples (collapsible solution steps), Common mistakes, "Practise this topic"; previous/next topic; bookmark.
- **Data:** none exists — requires a reviewed content model (lesson/notes entity with provenance, version, licence, two approvals). KL entries are drafts and **must not** appear.
- **Empty (today, everywhere):** "Notes for this topic are not available yet." + Practise topic (if questions exist).
- **Mobile:** full width, 18 px serif, sticky bookmark in header.
- **Accessibility:** heading structure, MathML, adjustable text size (Settings).
- **Ads:** never.
- **Now?** Shell and empty state only. Content: R5 + R7 (KL licence; content pipeline).

## S-10 Formula sheet `…/[chapter]/formulas`

- **Purpose:** compact revision of formulas with validity conditions.
- **Layout:** table: formula (MathML), meaning of symbols, validity/conditions, units; print-friendly.
- **Data:** KL formulas exist as **drafts** (35); only **approved** entries with display permission may show. Today: 0.
- **Empty:** "Formula sheet not available yet."
- **Now?** Shell only — R5 + R7.

## S-11 Practice hub `/practice`

- **Purpose:** start practice quickly; resume; see recent sessions.
- **Layout:** "Resume" banner if a practice attempt is in progress; **Quick start**: chapter picker (searchable, grouped by subject) + count (5/10/20) + Start; link "Custom practice"; **Mistakes to revise (n)** link; recent practice sessions table.
- **Data:** `listAttempts`, `startAttemptAction` (A); chapter list (B).
- **Empty:** "No practice yet. Pick a chapter to start."
- **Error:** start failure message (already via cookie pattern) keeps choices.
- **Mobile:** quick start as a bottom-sheet picker.
- **Accessibility:** combobox pattern for chapter search.
- **Notice:** while content is synthetic, a single quiet banner "Practice questions are synthetic development items and have not been reviewed."
- **Now?** Yes — R3.

## S-12 Custom practice builder `/practice/new`

- **Purpose:** compose a session across chapters.
- **Layout:** step list: Subjects → Chapters (multi) → Topics (optional) → Question types available in this track → Count → Mode (Untimed with instant feedback / Timed with official marking) → Start. Summary panel shows "32 questions available".
- **Data:** attempt API supports track, subject, chapter, count, mode, duration (A). **Not supported:** multiple chapters, topics, question-type and difficulty filters (R4).
- **Difficulty:** hidden until difficulty is `calibrated` (DD-P2).
- **Empty:** too few questions → "Only 3 questions match. Start with 3 or widen your choice."
- **Mobile:** each step collapsible.
- **Now?** Partly — R3 + R4.

## S-13 Practice runner `/attempts/[id]` (mode practice) — critical screen

- **Purpose:** answer one question at a time with immediate feedback.
- **Layout:** top strip: title, context, progress "4 of 10", Exit (returns to where practice started; attempt stays resumable). Centred 720 px question block: status badges (e.g. *Synthetic · Not reviewed · Unofficial marking +1/0*), stem (18 px; plain text until Stage 8), options as full-width rows with letters, or numeric input with unit hint; **Check answer**. After checking: result row (Correct / Not correct, the stored key, explanation only if present, with its review status badge), **Next** (primary). Bookmark and Report a problem appear in Stage 6.
- **Data (existing):** `getAttempt`; `PUT /api/v1/attempt-questions/[id]/response` with `clientSeq`, `timeSpentMs`; submit.
- **Resilience:** unsent drafts kept in `sessionStorage` per attempt question; retried in order on reconnect.
- **Loading:** question skeleton; Check button busy state keeps its width.
- **Error:** "Not saved — Retry" inline; the answer stays on screen.
- **End:** last Next → submit → S-14.
- **Mobile:** actions sticky at bottom; options ≥ 48 px tall.
- **Accessibility:** radio/checkbox group with legend; keys 1–4 or A–D select, Enter checks, N next; feedback in `role="status"` and focus moves to it.
- **Ads:** never.
- **Now?** Yes — R2 + R3 (Stage 6 actions R4; maths Stage 8).

## S-14 Practice summary `/attempts/[id]/summary`

- **Purpose:** close the loop after practice.
- **Layout:** score "7 of 10 correct" (with marking named); per-topic rows (n, correct); "3 mistakes saved to Revise"; actions: Retry wrong answers, Review all, Practise another chapter; chapter evidence meter update ("Thermodynamics: 14 of 15 answers").
- **Data:** attempt result (A); evidence from `getTrackAnalysis` (A).
- **Empty:** n/a. **Error:** retry.
- **Now?** Yes — R3 (+R4 for retry-from-list).

## S-15 Tests hub `/tests`

- **Purpose:** choose a timed test in the current context.
- **Layout:** sections: **In progress** (resume with time left); **Chapter tests** (choose chapter, length 15/30/45 min, marking named with its source; topic tests need a topic filter, Stage 6+); **Full-length mocks** (each listed config: "JEE Main Paper 1 pattern — Not available yet: pattern awaiting confirmation"); **Past tests** link to History.
- **Data:** attempts (A); marking schemes (A); exam configurations (C, ADR-033; none active).
- **Empty:** "No tests yet." **Blocked:** mocks row explains why.
- **Mobile:** stacked sections.
- **Ads:** none (owner rule: never before full-length mocks; keep the hub clean).
- **Now?** Yes for chapter tests — R3; mocks R5 + R7.

## S-16 Test instructions `/tests/[testKey]`

- **Purpose:** set expectations before the clock starts.
- **Layout:** title and format label ("EIE practice format" unless the test comes from a published, owner-confirmed configuration); facts table: duration, questions, question types, **marking scheme with source** from `marking_schemes`; for official patterns only: sections and whether answered-and-marked questions are evaluated; palette legend; keyboard shortcuts; interruption rules ("the timer keeps running if you leave"); checkbox "I have read the instructions"; **Start test**.
- **Data:** marking scheme (A); configuration (C, none published/active).
- **Error:** cannot start → reason (e.g. too few questions).
- **Mobile:** sticky Start after checkbox.
- **Accessibility:** legend as a list; checkbox labelled.
- **Now?** Yes in EIE practice format — R3; official pattern R7.

## S-17 Exam interface `/attempts/[id]` (mode exam) — critical screen

Two layers, never mixed: the **EIE practice format** (this specification,
buildable now) and the **official pattern** (counts, sections, timing,
marking, evaluation of answered-and-marked questions), which appears only
from a published, owner-confirmed ADR-033 configuration. Until then the
header says "Timed practice test — EIE format" and marking is labelled
with its source (`marking_schemes`: JEE Main and NEET +4/−1 cited from the
bulletins; others "unofficial practice marking").

- **Purpose:** a faithful, calm computer-based test.
- **Layout (≥ 1024):** focus mode (no app navigation). Header: test title, subject tabs (from each question's subject), **timer** (server deadline, tabular), Exit. Main: question number, marks, type label ("Numerical value — enter a number"), stem, options or input. Action bar: **Save & Next** (primary), **Mark for Review & Next**, **Clear Response**, Previous. Right column 320 px: legend with counts, palette grid, **Submit**.
- **Palette states (existing data, no backend change):** no response row = *Not visited*; `visited` = *Not answered* (an empty save is sent when a question is first opened); `answered`; `marked`; `answered_marked`. Shapes and labels per `DESIGN.md` §8.
- **Clear Response:** saves an empty answer through the existing API (status returns to `visited`).
- **Autosave:** each answer change saved after ≈ 800 ms idle and on navigation, with `clientSeq`; offline → queued on the device, replayed in order, non-blocking banner.
- **Submit dialog:** counts per subject (answered, not answered, marked, answered & marked, not visited); "You cannot change answers after submitting"; Go back / Submit.
- **Time-out:** auto-submit at the server deadline (existing); queued answers made before the deadline are sent first; whether the server accepts late-delivered answers is the existing OPEN Phase 8 item.
- **Interrupted:** reopening shows the resume dialog with time left (S-27); responses reload from the server.
- **Mobile:** header with timer and palette button (bottom sheet); action bar sticky (Save & Next full width).
- **Accessibility:** palette as a labelled grid ("Question 7, answered and marked for review"); timer announced at 10 and 5 minutes only; shortcuts Alt+S, Alt+M, Alt+C, Alt+N, Alt+P (listed in S-16, can be turned off); focus never lost on autosave.
- **Ads, notifications, promotions:** never.
- **Now?** Yes in EIE practice format — R2 + R3. Official sections and per-section rules: R4 + R7.

## S-18 NEET paper-style mode `/attempts/[id]?view=paper`

- **Purpose:** rehearse NEET as the pen-and-paper exam it is.
- **Label:** "Paper view — EIE practice format"; never "NEET pattern" until a configuration is confirmed (DD-O8).
- **Layout:** left: continuous scrolling question booklet grouped by subject; right (or bottom sheet on mobile): compact answer grid (one row per question in the attempt) with bubbles A–D; timer; Submit. No palette colours beyond filled/unfilled bubbles, matching the paper experience.
- **Data:** same attempt and response APIs (A); grading unchanged.
- **Now?** Frontend only — R2; offering it as "NEET pattern" needs the confirmed configuration — R7.

## S-19 Test result `/attempts/[id]/result` — critical screen

- **Purpose:** an honest, useful summary after a test.
- **Layout:** summary band: score / max, marking scheme named with source (or "unofficial practice marking"), time used, and the format label ("EIE practice format" until an official pattern exists). Counts: correct, incorrect, unanswered, marked. Per-subject table: score, accuracy (n), time. Time-per-question strip plot with table toggle. **Chapters in this test** rows: answered, correct, and a link to the chapter's evidence meter — labelled "this test only"; no weak labels from a single test. Actions: **Review answers** (primary, S-20), Review wrong answers, Back to Tests.
- **Not shown:** rank, percentile, predicted score, college prediction.
- **Unvalidated banner** while questions are synthetic or unreviewed.
- **Data (existing):** attempt with results; `timeSpentMs` per response.
- **Empty:** n/a. **Error:** retry; score is never shown partially.
- **Mobile:** stacked; tables scroll horizontally with a sticky first column.
- **Accessibility:** each chart has a summary sentence and a table.
- **Ads:** none (recommendation; DD-O5).
- **Now?** Yes — R3.

## S-20 Answer review `/attempts/[id]/review`

- **Purpose:** learn from each question.
- **Layout:** filter tabs: All · Wrong · Unanswered · Marked · Correct; left list (number, status icon); main: question, your answer, correct answer (reviewed key), marks gained, time spent, explanation **only if approved** (status badge shown), Bookmark, Report a problem.
- **Data:** attempt with review payload (A).
- **Empty filter:** "No wrong answers in this test."
- **Mobile:** list becomes previous/next with a filter select.
- **Now?** Yes — R3; explanations need reviewed content (R5) or engine explanations after gates (R6 + R7).

## S-21 Progress overview `/progress/[context]`

- **Purpose:** honest picture of preparation in one context.
- **Layout:** header with context; **Coverage** (chapters practised / total per subject, bars with numbers); **Accuracy trend** (tests over time, line with n); **Chapters with enough evidence** (sorted by accuracy, confirmed); **Preliminary** collapsible block labelled "Lowest so far — preliminary, based on fewer answers than the evidence threshold"; **Still building evidence** list with "9 of 15 answers · 2 of 3 sessions"; study days per week (last 8 weeks).
- **Data:** `getTrackAnalysis` (A): `chapters`, `weakestChapters` (confirmed), `preliminaryChapters`, `nextEvidence`; weekly days from its events. Subject-level labels are not shown (subject minimum PROPOSED). Unvalidated banner while data is synthetic.
- **Empty:** "Not enough attempts yet. Your progress appears after you practise a few chapters." (no zero-valued charts).
- **Error:** per section retry.
- **Mobile:** stacked; trend chart full width.
- **Accessibility:** every chart has summary + table.
- **Now?** Yes — R3.

## S-22 Subject progress `/progress/[context]/[subject]`

- **Purpose:** chapter-level detail for one subject.
- **Layout:** table: chapter, answers (first attempts), sessions, accuracy (only if ≥ preliminary minimum; label), evidence state, last practised, action (Practise).
- **Data:** analytics per chapter (A).
- **Empty:** "No practice in Chemistry yet."
- **Now?** Yes — R3.

## S-23 Revise `/revise`

- **Purpose:** act on mistakes and saved items.
- **Layout:** tabs **Mistakes** (grouped by context → subject → chapter; each row: question excerpt, date, "Practise again"; select several → *Practise selected*; *Mark as understood*), **Saved** (bookmarks with notes).
- **Data:** mistakes derivable from `attempt_responses` where first attempt incorrect (R4 RPC); resolved flag and bookmarks need tables with RLS (R4); attempt from question list (R4).
- **Empty:** "No mistakes saved yet. Wrong answers from practice and tests appear here."
- **Now?** R4.

## S-24 History `/history`

- **Purpose:** every attempt in one place.
- **Layout:** filters (context, mode, date); table: date, title, context, mode, score/max or "In progress", time; row → result/summary.
- **Data:** `listAttempts` (A).
- **Empty:** "No attempts yet."
- **Now?** Yes — R3.

## S-25 Settings `/settings/*`

- **Purpose:** manage account and preferences.
- **Layout:** left sub-nav (top tabs on mobile): Profile, Exams (S-26), Study, Notifications, Appearance, Security, Privacy.
  - *Profile:* display name, date of birth, preferred language (English only for now).
  - *Study:* days per week target, target exam year, default practice count, show/hide timer in practice.
  - *Notifications:* in-app only (revision reminders, test still running). Email/push: "Not available yet".
  - *Appearance:* theme (System / Light / Dark), text size (100/112/125 %), reduce motion (overrides OS).
  - *Security:* change password, sign-in methods, sign out of other sessions.
  - *Privacy:* what EIE stores (plain language), download my data, delete my account (request flow), guardian information for minors.
- **Data:** profile service (C); preferences (R4); sessions (Supabase Auth, R4); data export and deletion (R7 policy + R4).
- **Now?** Profile, appearance (client-side, stored locally first) — R2/R3; others R4; privacy R7.

## S-26 Manage exams `/settings/exams`

- **Purpose:** add, change or hide study contexts.
- **Layout:** current contexts as rows (track, class, subjects, since date, "Set as current", "Hide"); "Add an exam" (only active tracks); explanation that history stays per context.
- **Data:** enrolments (C: add, remove, set `is_primary`); class (profile). CBSE subject subset deferred to the Stage 7 preferences migration.
- **Now?** Yes on synthetic accounts — R3; activation R7.

## S-27 System states

| State | Behaviour |
|---|---|
| 404 | "This page doesn't exist." Links: Home, Learn |
| Error boundary | "Something went wrong on our side." Retry, Home; reference id; no stack trace |
| Offline banner | Thin top banner "You're offline. Answers are saved on this device." |
| Resume dialog | "Your test is still running — 1 h 12 min left. Resume" (or "Your test was submitted automatically at 4:00 pm. See result") |
| Session expired | Sign-in panel inline with `next` back to the attempt |
| Maintenance | Read-only notice from a feature flag (later) |

**Now?** Yes — R2.
