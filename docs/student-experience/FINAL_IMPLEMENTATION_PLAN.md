# Student experience: final implementation plan

**Status: implementation started 2026-12-09 at the owner's request
(Stages 0–7 tested locally; progress in `IMPLEMENTATION_STATUS.md`).**
This file is authoritative for scope, order and acceptance; the other
documents in this folder hold the detail. A recommendation here is not an
approval. Implementation is PF-7, on **synthetic accounts only**.

## 1. Product direction

A premium, calm, India-first study environment for CBSE 8–12, JEE Main,
JEE Advanced and NEET, built on the existing Next.js + Supabase
application. It is organised around one loop: **Home → Learn → Practice →
Test → Review → Progress**, always inside one **study context**. It is
not a chatbot, a gamified app or a bare question bank. Three things set
it apart: exam fidelity per track, visible content status, and analytics
that state their evidence.

## 2. Fixed rules (governance, unchanged)

- PF-7 uses synthetic accounts only. No real students, sign-up or track
  activation without the owner (ADR-033 condition 7).
- No unreviewed educational content shown as reviewed. AI-generated
  content needs two human approvals. No Knowledge Layer drafts are shown
  (KL licence pending).
- No engine output, "verified" label or recommendation for students (no
  gate met; ADR-032; G-2 pending).
- No fabricated difficulty, mastery, rank, percentile or predicted score.
  Difficulty stays hidden until it is calibrated.
- Chapter evidence threshold: **15 first-attempt answers across ≥ 3
  sessions** (APPROVED). Analytics tiers: **Confirmed / Preliminary /
  Unvalidated**, always labelled (`STUDENT_PRODUCT_VISION.md` §1.1).
- No ads, tracking SDKs or third-party scripts. Ad policy is untouched;
  the only candidate areas are Home and Learn browsing (owner rule), and
  they stay unbuilt.
- Existing routes, APIs, RLS and security rules are preserved.

## 3. Core model decisions (resolved in this consolidation)

| Topic | Resolution |
|---|---|
| Study context | One `student_track_enrollments` row. JEE Main, JEE Advanced, NEET: the track alone. CBSE: the track plus the profile class (one CBSE context; a dropper has none). Max four contexts (one per track, existing unique constraint). Current context = existing `is_primary`. No migration |
| Class change | Re-scopes the CBSE context; older attempts stay in History under their class and never count toward the new class |
| Exam fidelity | The **EIE practice format** (palette, shortcuts, paper view) ships now. **Official patterns** (sections, counts, evaluation of answered-and-marked questions) appear only from a published, owner-confirmed ADR-033 configuration |
| Palette states | Derived from existing data: no response = not visited; `visited` = not answered; `answered`; `marked`; `answered_marked`. Clear Response = save an empty answer |
| Analytics source | One `getTrackAnalysis` call per request feeds Home, Chapter, Progress and the Result's chapter rows. Weekly days come from its events. No new aggregate |
| Maths | LaTeX subset in the existing text columns → validated → MathML in Server Components → in-process cache by hash. Converter: Temml (needs DD-O13). Plain text until then |
| Motivation | Weekly study rhythm (days this week against a target), no streaks, points or leaderboards |

## 4. Navigation and screens

The primary navigation is Home, Learn, Practice, Tests and Progress
(left rail on desktop, bottom tab bar on mobile). Revise and History are
secondary items. A context switcher sits in the top bar. Exam focus mode
hides all navigation. Routes are listed in
`STUDENT_INFORMATION_ARCHITECTURE.md` §3, and these existing URLs are
kept: `/dashboard`, `/practice` and `/attempts/[id]`.

**Critical screens** (full specifications are in
`STUDENT_SCREEN_SPECIFICATIONS.md`):

| Screen | Must deliver |
|---|---|
| **S-17 Exam interface** | Focus mode, server timer, five-state palette with shapes and text, Save & Next / Mark & Next / Clear / Previous, debounced autosave, offline queue, submit dialog with counts, resume dialog, full keyboard support, "EIE practice format" label |
| **S-05 Home** | One next-step card from a visible rule (resume → continue chapter → mistakes → start), weekly rhythm, continue learning, recent results, subject coverage, an insight row only when confirmed, honest first-run states |
| **S-13 Practice runner** | One question at a time, check → feedback with the stored key and review status, letter/number keys, local draft persistence, retry on save failure |
| **S-08 Chapter** | Draft syllabus scope, evidence meter (n of 15, sessions of 3), Practise / Chapter test actions, history; Notes and Formulas tabs honestly empty |
| **S-19 Result** | Score with the marking source, counts, a per-subject table, time per question, chapter rows marked "this test only", Review answers; no rank or prediction |

They connect as follows: Home → Chapter → Runner or Exam → Summary or
Result → Review → Revise, with Progress and Chapter reading the same
analysis.

## 5. Design-system direction

Warm paper neutrals with ink text, one **scholar blue `#24459C`** and a
sparing **ochre accent `#9A5B13`**. Subject colours appear only as small
identifiers. Fonts: IBM Plex Sans for the interface, Source Serif 4 for
reading and STIX Two Math, all self-hosted with `next/font`. The theme is
light by default, with an optional dark theme that follows the OS. Cards
are one level deep, borders are hairlines, and shadows appear only on
floating layers. Motion is 120–240 ms and respects reduced motion. Charts
are hand-written SVG, always show n, and have a table alternative. The
target is WCAG 2.2 AA, and every proposed token pair meets it
(`DESIGN.md`). If the owner declines DD-O12, the PF-1 tokens and system
fonts stay, and only the layouts change.

## 6. Implementation stages

Each stage is a set of small PRs. A stage depends on the stages listed
before it, and none starts without the owner's go-ahead on PF-7.

| Stage | Scope | Depends on | Migration |
|---|---|---|---|
| **0 Prototype** | Static, clickable prototypes of S-17, S-05, S-13, S-08 and S-19 on synthetic data, in the app on a dev-only route (no new tooling) | PF-7 go-ahead | None |
| **1 Design foundation** | Tokens and typography (DD-O12 outcome), responsive shell, bottom tab bar, context switcher (`is_primary`), focus mode, skeleton/empty/error/offline components, S-01, S-02, S-27 | 0 | None |
| **2 Core study** | S-11 practice hub, S-13 runner, S-14 summary, S-20 review, S-24 history, keyboard shortcuts, draft persistence | 1 | None |
| **3 Examination** | S-15 chapter tests, S-16 instructions, S-17 exam interface, palette, clear response, submit dialog, resume, offline queue, S-18 paper view (EIE format), S-19 result | 2 (runner, review, persistence) | None |
| **4 Home** | S-04 onboarding, S-05 Home, next-step rule, weekly rhythm (target on device), empty states | 2, 3 (attempt and result links) | None |
| **5 Learn and analytics** | S-06 Learn hub, S-07 subject, S-08 chapter, S-21 progress, S-22 subject progress | 4 (context), 2 (practice start) | None |
| **6 Revision** | S-23 mistakes and bookmarks, practise selected, report a problem, S-12 multi-chapter/topic builder | 2, 5 | Yes: one bundle, RLS + pgTAP |
| **7 Settings** | S-25 profile, study preferences, appearance, security, in-app notifications; S-26 manage exams; S-03 password reset | 1, 4 | Yes: preferences + notifications |
| **8 Mathematics** | Format validator, server MathML, cache, `alttext`, fallback | DD-O13 approved; can run in parallel after Stage 2 | None |
| **Later (gated)** | Reviewed notes and formulas, human-reviewed explanations, official sections and full mocks, validated engine output, recommendations, ads, real students | Owner decisions, reviewers, gates | As needed |

## 7. Acceptance criteria (every stage)

- `npm run check:quick` is green. Typecheck and lint pass. Unit tests
  cover new pure logic (the next-step rule, palette state derivation, the
  weekly-days calculation and the maths validator).
- Playwright runs on mobile and desktop for every new page and covers
  keyboard paths, labels, focus, empty states, no ads and track
  separation (no data from another context appears).
- The token contrast test passes for every colour pair used. Pages reflow
  at 320 px and resize to 200 %.
- Every screen shows its labels: Draft syllabus, Synthetic or Not
  reviewed, Unofficial marking, EIE practice format, and the analytics
  tier.
- Synthetic accounts only. No new third-party script. Any new dependency
  has an ADR line.
- Stages 6–7 also need migrations with RLS, pgTAP tests, regenerated
  types and `DATABASE_SCHEMA.md` and `SECURITY.md` updates.
- **S-17-specific:** an answer survives a reload, offline toggling and a
  deadline auto-submit. Palette counts match the submit dialog. No answer
  is lost or reordered, as shown by a `clientSeq` test.
- Docs updated in the same PR (`PROGRESS.md`, and the relevant file
  here). Independent code review before merge under the standing
  conditions.

## 8. Owner approvals still outstanding

**Needed before implementation starts:**

1. **Resume PF-7** after the planning checkpoint, on synthetic accounts.
2. **DD-O12: visual identity** (new palette and fonts). If declined, the
   existing PF-1 tokens are used. This does not block the other stages.
3. **DD-O13: maths converter dependency** (Temml) and its ADR. This
   blocks Stage 8 only.

**Not needed now** (these gate later capabilities):

- DD-O1 to DD-O3: real students, Google sign-in and guardian consent.
- DD-O4: which tracks to activate.
- DD-O5 and DD-O6: ad slots and the monetisation model.
- DD-O7: cross-track evidence.
- DD-O8: official exam patterns.
- DD-O9: accommodations.
- DD-O10: email or push notifications.
- DD-O11: content authorship and the KL licence.
- DD-O14: CBSE subjective practice.
- DD-O15: student research.
- DD-O16: data retention.

## 9. Explicit blockers

| Blocked capability | Blocker |
|---|---|
| Any real student, sign-up, Google sign-in | Owner approval, security review items, DPDP guardian consent, OAuth client |
| Showing any track to ordinary accounts | No track is active (ADR-033 condition 7) |
| Notes, worked examples, formula sheets | No reviewed content; KL licence pending |
| Official sections and full-length mocks | No owner-confirmed patterns; too few reviewed questions |
| Explanations presented as reviewed | No human-reviewed explanations |
| Engine solutions, difficulty, recommendations | No gate met; ADR-032; EIE-06 |
| AI tutor | G-2 |
| Ads | Ads module not built; DD-O5 and DD-O6 |
| CBSE 8–10 contexts | Activation (owner); the class 8 row is added then |
