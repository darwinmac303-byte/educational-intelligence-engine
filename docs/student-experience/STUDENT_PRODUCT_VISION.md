# EIE student product vision

**Status: PROPOSAL, consolidated 2026-12-09.** Written against `main` at
`a45146f` and the unmerged planning-checkpoint report (PR #43). Nothing
here is implemented, approved or activated by being written. Decisions
that need the owner are listed in `DESIGN_DECISIONS.md` §3; the
authoritative scope, order and acceptance criteria are in
`FINAL_IMPLEMENTATION_PLAN.md`.

**Document set.** The owner's consolidation request refers to six
documents; the folder actually holds the eight below (all eight were
consolidated, none removed, so no requirement is lost) plus
`FINAL_IMPLEMENTATION_PLAN.md`. Where any document disagrees with the
final plan, the final plan wins.

| # | Document | What it answers |
|---|---|---|
| 0 | `FINAL_IMPLEMENTATION_PLAN.md` | **Authoritative**: direction, stages, dependencies, acceptance, blockers |

| 1 | `STUDENT_PRODUCT_VISION.md` (this) | Who, why, principles, the journey, capability baseline |
| 2 | `DESIGN_RESEARCH.md` | What seven reference platforms do well and badly, and what EIE takes from them |
| 3 | `STUDENT_USER_FLOWS.md` | Step-by-step flows with diagrams |
| 4 | `STUDENT_INFORMATION_ARCHITECTURE.md` | Navigation, routes, track → class → subject → chapter → topic |
| 5 | `DESIGN.md` | Proposed visual identity and design system (tokens with values) |
| 6 | `STUDENT_SCREEN_SPECIFICATIONS.md` | Screen-by-screen specification (S-01..S-27) |
| 7 | `DESIGN_DECISIONS.md` | Recommendations, alternatives, open and owner decisions |
| 8 | `IMPLEMENTATION_READINESS.md` | Readiness code per feature (order: see the final plan) |

---

## 1. Capability classification used in every document

Every feature, screen and data source in this folder carries one of these
labels. They describe the **repository as audited on 2026-12-09**, not the
specification.

| Class | Meaning | Example |
|---|---|---|
| **A** | Implemented and usable | Email + password sign-in; server-graded attempts; per-student analytics |
| **B** | Implemented but dependent on synthetic or test data | Practice and timed tests (36 synthetic fixtures); curriculum pages (draft syllabi) |
| **C** | Partially implemented | Profile (form exists, no onboarding); exam configurations (exist, engine does not read them, no track active) |
| **D** | Specified but not implemented | Onboarding, Learn hierarchy with progress, Progress page, bookmarks, settings |
| **E** | Requires future EIE engine integration | Engine solutions/explanations, automatic placement, difficulty labels, recommendations |
| **F** | Blocked by an owner decision, legal approval, validation or external dependency | Track activation, KL content display, mocks, Google sign-in, real students, ads, tutor |

### 1.1 Terminology used everywhere

| Term | Meaning |
|---|---|
| **Study context** | One exam track a student is enrolled in; for CBSE also the student's class (see `STUDENT_INFORMATION_ARCHITECTURE.md` §1.1) |
| **Confirmed** (analytics) | Chapter result that meets the APPROVED evidence threshold: ≥ 15 first-attempt answers across ≥ 3 sessions |
| **Preliminary** (analytics) | "Lowest so far" result below the threshold (display approved 2026-11-29); its minimum of 5 answers is PROPOSED; never drives Home or recommendations |
| **Unvalidated** (analytics and content) | Anything computed from synthetic or unreviewed questions, or produced by the engine without a met gate. Always labelled; today **all** student data is in this tier |
| **EIE practice format** | Test interface conventions EIE proposes (palette, shortcuts, paper view) |
| **Official pattern** | Question counts, sections, timing and marking taken from a published, owner-confirmed ADR-033 exam configuration. None exists yet |

### 1.2 Baseline: what a student can do today (verified in code)

| Capability | Class | Evidence in repo |
|---|---|---|
| Sign in with email + password | A | `src/app/(public)/login`, `src/server/auth/` |
| Self-registration | F (closed by design) | `auth.registration` flag default closed (PF-3, PR #34) |
| Google sign-in | F | Coded; needs the owner's Google Cloud OAuth client |
| Password recovery | D | No route exists |
| Profile: display name, class 9–12/dropper, date of birth, language | C | Form on `/dashboard`; `public.classes` holds `9, 10, 11, 12, dropper` only — **class 8 is not a selectable profile level** although exam configurations allow CBSE 8–12 (not needed until CBSE 8–10 is activated) |
| Track enrolment | C | `student_track_enrollments` (one row per track, `is_primary`, `target_year`); no track is `active`, so an ordinary account sees none (ADR-033 condition 7) |
| Public syllabus browse per track | B | `/curriculum`, `/curriculum/[track]` (draft syllabi CBSE 2026-27, JEE Main 2027, NEET 2026; JEE Advanced not mapped) |
| Practice (instant check per answer) | B | `/practice` → `/attempts/[id]`; filters: track, subject, chapter (API), count; 36 synthetic fixtures labelled unreviewed |
| Timed test (server deadline, +4/−1 JEE Main/NEET, palette, mark for review) | B | `AttemptRunner.tsx`; marking schemes cited; CBSE has no exam mode; JEE Advanced has no questions |
| Answer review after attempt | B | Stored key + fixture explanation where present |
| Analytics: per-track evidence, confirmed vs preliminary, honest empty states | A (logic) / B (no real data) | `src/server/engine/weakness.ts` — chapter minimum 15 items, 3 sessions (APPROVED); subject and preliminary minimums PROPOSED |
| Learning material (notes, lessons, formula sheets, worked examples) | D + F | No reviewed content; 115 KL drafts, 0 approved; KL licence pending |
| Full-length mocks | F | Patterns not owner-confirmed; too few questions |
| Bookmarks, mistakes notebook, study goals, streaks, notifications, settings | D | No tables or routes |
| Mathematical notation rendering | D | Stems are plain text (`questions.stem text`); no math renderer |
| AI tutor, engine output to students, recommendations | E + F | G-2 pending; no gate met; ADR-032 |
| Ads | F | `ads.enabled` false; ads module not built |

---

## 2. Vision

> **EIE is the calm, honest study room for India's most demanding exams.**
> Each student sees one clear next step, practises in a pattern that
> matches the exam they will actually sit, and is told the truth about
> what the evidence does and does not show.

EIE does not compete on video volume, live-class celebrity or rank
anxiety. It competes on three things that the reference platforms do
unevenly (`DESIGN_RESEARCH.md`):

1. **Exam fidelity per track.** A JEE Main student practises in a CBT
   interface with the exam's real palette semantics; a NEET student
   practises a pen-and-paper exam as a paper; a CBSE student studies by
   class and chapter against the board syllabus. Tracks are never
   blended.
2. **Trustworthy content and feedback.** Every question, key and
   explanation shows its review status. Nothing unreviewed is presented as
   approved, nothing synthetic as real, nothing "verified" by the engine
   as correct.
3. **Evidence-honest analytics.** A chapter is called weak only when the
   approved evidence threshold is reached; until then the student sees
   what is still needed.

## 3. Target students

| Persona (synthetic, for design only) | Track(s) | Context | What they need most |
|---|---|---|---|
| **Aarav, 16, Class 11, Pune** | JEE Main + CBSE 11 | Coaching after school, studies 3–4 h/day on a laptop and phone | One place for board and entrance prep without mixing them; chapter practice; timed CBT practice |
| **Meera, 17, Class 12, Patna** | NEET-UG + CBSE 12 | Mid-range Android phone, intermittent 4G, self-study | Light pages, resumable sessions, NCERT-aligned Biology practice, paper-style mocks |
| **Kabir, 18, dropper, Kota** | JEE Main + JEE Advanced | 8–10 h/day, desktop | Serious full-length mocks, deep result analysis, mistake review, no distractions |
| **Ananya, 13, Class 8, Bengaluru** | CBSE 8 (long-term scope, **not activated**) | Parent-supervised | Simple Learn browsing, short practice; guardian consent (not built) |

Constraints that apply to all of them: most are **minors** (DPDP
verifiable parental consent, no behavioural tracking or targeted
advertising of children — an owner/legal decision before real users),
many are on **phones on slow networks**, and all spend **long sessions**
reading dense notation.

## 4. Primary goals (student outcomes, not vanity metrics)

1. Know at any moment **what to study next** and why.
2. **Cover the syllabus** of the chosen exam, chapter by chapter, with
   visible coverage.
3. **Practise** in the exact formats of the chosen exam and get immediate,
   reviewed feedback.
4. **Rehearse the exam** under realistic conditions and recover safely
   from interruptions.
5. **Learn from mistakes**: every wrong answer becomes something to
   revisit.
6. **See honest progress**: accuracy and coverage with their sample sizes,
   and weak areas only when the evidence supports them.

## 5. Product principles

| # | Principle | In practice |
|---|---|---|
| P1 | **One next step** | Home leads with a single primary action ("Continue Kinematics practice"), derived from a visible rule, never a hidden model |
| P2 | **Tracks stay separate** | One current study context (e.g. *JEE Main*, *CBSE Class 12*); switching is explicit; progress, analytics and tests never merge across tracks |
| P3 | **Honesty is a feature** | Status badges (Draft, In review, Approved, Synthetic, Unofficial marking, Not enough evidence) are part of the design language, not disclaimers |
| P4 | **Exam fidelity over novelty** | The exam interface follows each exam's functional conventions; EIE's own styling stays out of the way |
| P5 | **Calm, academic, premium** | Paper-like surfaces, generous reading measure, restrained colour, no confetti, no countdown pressure outside tests |
| P6 | **Learning over engagement** | Motivation features must support learning (consistency, coverage, revision); no points, leaderboards or loot |
| P7 | **Built for weak networks and long sessions** | Server-rendered pages, small bundles, autosave, resumable attempts, no heavy media by default |
| P8 | **Accessible by default** | WCAG 2.2 AA, keyboard-complete exam interface, screen-reader math, colour never the only signal |
| P9 | **Nothing distracts a student who is answering** | No ads, prompts, promos or notifications in lessons, practice, tests or review |
| P10 | **Design the screen, document the dependency** | Unavailable features appear as clearly labelled "Not available yet" states, never as fake content |

## 6. The complete student journey

```mermaid
journey
  title A student's journey through EIE (proposed)
  section Arrive
    Read landing and public syllabus: 3: Student
    Sign in (invite only until registration opens): 3: Student
  section Set up (≤ 90 seconds)
    Choose exam track(s): 4: Student
    Choose class (and CBSE subjects): 4: Student
    Optional: target year, weekly study days: 3: Student
  section Study loop (daily)
    Home: see one next step: 5: Student
    Learn: chapter overview, notes when reviewed: 4: Student
    Practice: chapter or topic set, instant feedback: 5: Student
    Revise: mistakes and bookmarks: 4: Student
  section Rehearse (weekly)
    Topic test, timed: 4: Student
    Full mock (when patterns confirmed): 3: Student
    Result and answer review: 4: Student
  section Reflect
    Progress: coverage, accuracy, evidence-based weak chapters: 4: Student
    Adjust exams or goals in settings: 3: Student
```

The loop is **Home → Learn → Practice → Review mistakes → Test → Progress
→ Home**. Each step is specified in `STUDENT_USER_FLOWS.md` and each
screen in `STUDENT_SCREEN_SPECIFICATIONS.md`.

## 7. What EIE deliberately does not do (now)

- No AI tutor, chatbot or AI-generated explanations (G-2 pending).
- No engine solutions, "verified" badges or difficulty labels shown to
  students (no gate met; ADR-032).
- No personalised recommendation model; Home rules are explainable and
  deterministic.
- No leaderboards, points, coins, ranks against other students, or
  All-India-rank predictions (no real cohort exists, and a predicted rank
  would be a fabricated statistic).
- No live classes or video library (cost, content, and not EIE's
  differentiator; revisit later).
- No ads anywhere a student is learning or answering; ads are not built.
- No activation of any track, including CBSE 8–10, by any design choice.

## 8. Success measures (to be defined with real data; none claimed now)

Proposed, not targets: proportion of new students who finish onboarding;
weekly study days per active student; chapters reaching the evidence
threshold; mistakes revisited within 7 days; attempt recovery success
after interruption; accessibility audit pass. No number is claimed until
measured on real, consented users (CLAUDE.md §5.3, §5.7).
