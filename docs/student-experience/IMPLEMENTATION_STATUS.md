# Student website — implementation status

Started 2026-12-09 at the owner's request ("EIE — BEGIN STUDENT WEBSITE
DEVELOPMENT"), following `FINAL_IMPLEMENTATION_PLAN.md`. Workstream A only
(the student-facing website); Workstream B (content and engine) is not
touched. Status words follow `CLAUDE.md` §5.1.

Everything below runs against the local Supabase stack with **synthetic
accounts only**. Registration stays closed, no track is activated, nothing
is deployed, pushed or merged.

## What is built

| Stage | Screens | Status |
|---|---|---|
| 0 Previews | `/preview` index, Home (S-05), Chapter (S-08), Practice runner (S-13), Timed test runner (S-17), Result (S-19) with six original demo items | **Tested locally** (unit + E2E). Development only: a production build serves them only with `EIE_PREVIEWS=1` |
| 1 Foundations | Provisional palette and type tokens (light and dark, DD-O12 still open), shell with rail, top bar, context switcher, bottom tabs, focus mode for runners and onboarding, theme cookie | **Tested locally** (contrast pairs for both themes in `tokens.test.ts`, E2E) |
| 2 Timed test runner | Palette with the five NTA-style states (shape and text, not colour alone), save & next, mark for review, clear, subject filter, server-derived timer with 5- and 1-minute announcements, deadline auto-submit, autosave (600 ms), ordered saves with `clientSeq`, offline queue, resume dialog, submit dialog with counts, keyboard shortcuts | **Tested locally** |
| 3 Practice and outcomes | Practice runner (check, feedback with the stored key, explanation labelled "not reviewed yet", drafts kept in the tab), practice summary, test result (score, subjects, time, this-test chapters; no rank, percentile or prediction), review with filters | **Tested locally** |
| 4 Tests and onboarding | Tests hub (only where an official marking scheme exists; CBSE says "No official exam pattern…"), instructions page with the palette legend and marking from the database, one-page onboarding, Home (next step, this week, continue learning, recent results, coverage) | **Tested locally** |
| 5 Learn and Progress | `/learn/[context]/[subject]/[chapter]/[topic]`, chapter tabs (Notes and Formulas are honest empty states), Progress per context and per subject (evidence counts and the existing analysis only) | **Tested locally** |
| 6 Revise | Mistakes by chapter (a question counts once, by its latest answer), review and practise-again links, bookmarks | **Tested locally**; bookmarks are device-local (below) |
| 7 History and Settings | History (All / Practice / Tests), Settings: profile, exams (current, target year, add), study target, notifications (honest empty state), appearance, privacy and data, sign-in and security | **Tested locally**; study target device-local (below) |

Not built: the maths converter (DD-O13, Stage 8), full-length mocks
(blocked on confirmed patterns), the tutor (G-2), any engine output shown
as verified (gates, ADR-032), ads.

## Integration points (device-local until the Stage 6/7 migrations are approved)

| Data | Where it lives now | Replace with |
|---|---|---|
| Bookmarks (with track and chapter, so Revise shows them only in their context) | `localStorage` `eie:bookmarks` via `src/lib/student/local-store.ts` | Stage 6 bookmarks table and service; the UI reads through `parseBookmarks` / `toggleBookmark` |
| Problem reports | `localStorage` `eie:reports` | Stage 6 reports table and a staff review queue |
| Weekly study target | `localStorage` `eie:prefs` | Stage 7 preferences table |
| Theme | cookie `eie_theme` | can stay a cookie |
| Unsent answers | `localStorage` `eie:answers:<attemptId>` (cleared once acknowledged) | stays on the device by design |
| Practice drafts | `sessionStorage` `eie:draft:<attemptId>` | stays on the device by design |

Every screen that shows device-local data says so. Clearing device data
(Settings › Privacy) never removes unsent answers.

## Rules kept

- Content labels come from `src/lib/student/content-label.ts`; no screen
  says "verified". Synthetic items read "Synthetic item · not reviewed".
- No rank, percentile, predicted score, mastery or calibrated difficulty.
  Evidence states use the approved minimum (15 answers over 3 sessions).
- Study contexts are separate: one enrolment is one context; a CBSE context
  is one class, and practice, attempts, events and the analysis are limited
  to that class's chapters (`getTrackActivity(…, chapters)`). E2E:
  `e2e/student-contexts.spec.ts`.
- No new migration, dependency, service or external call. Fonts are CSS
  font stacks only (IBM Plex Sans / Source Serif 4 when installed, system
  fonts otherwise); loading them with `next/font` waits for DD-O12.

## Deviations from the plan

- Preview demo items use a demo marking (+1, 0, 0) so they cannot be read
  as any exam's pattern.
- Notifications has no switches: nothing sends notifications yet, so a
  switch would do nothing.
- "Practise only my mistakes" is not offered: `start_attempt` cannot pick
  specific questions without a migration. Revise offers chapter practice
  and says so.

## How to see it locally

```
npm run build && EIE_PREVIEWS=1 npm run start   # previews at /preview
npx playwright test                              # needs the local Supabase stack
```
