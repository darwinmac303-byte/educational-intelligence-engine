# Student experience implementation readiness

**Status: PLAN (proposal), consolidated 2026-12-09.** Classifies each
feature by what it needs. The **implementation order, dependencies and
acceptance criteria are in `FINAL_IMPLEMENTATION_PLAN.md`**, which
supersedes the earlier sequence in this file. PF-7 is authorised on
**synthetic accounts only** and is paused for the 2026-12-09 checkpoint;
nothing here authorises work.

## 1. Readiness codes

| Code | Meaning |
|---|---|
| **R1** | Ready using existing capabilities (composition only) |
| **R2** | Frontend work only |
| **R3** | Integration with an existing API or service |
| **R4** | Backend change (migration, RPC, service, route) |
| **R5** | Content authoring through the two-approval review pipeline |
| **R6** | Validated EIE engine integration (gates met) |
| **R7** | Blocked by legal, security or owner decisions |

A feature is ready when its highest code is cleared.

## 2. Feature classification

| Feature | Screens | Class | Codes | Stage | Notes |
|---|---|---|---|---|---|
| Tokens, typography, light/dark themes | all | D | R2 (+R7 DD-O12 for new palette/fonts) | 1 | PF-1 tokens stay if DD-O12 is declined |
| App shell, bottom tab bar, context switcher, focus mode | all | C | R2 + R3 | 1 | Current context = `is_primary` (existing) |
| System states (404, error, offline, resume, session expired) | S-27 | C | R2 | 1 | |
| Landing and sign-in redesign | S-01, S-02 | A | R2 | 1 | No marketing numbers |
| Practice hub, runner, summary | S-11, S-13, S-14 | B | R2 + R3 | 2 | |
| Answer review, history | S-20, S-24 | B / A | R3 | 2 | |
| Keyboard shortcuts, draft persistence | S-13, S-17 | D | R2 | 2 | `clientSeq` already idempotent |
| Exam interface: five palette states, clear response, submit dialog, resume, offline queue | S-17, S-27 | C | R2 + R3 | 3 | All states derivable from existing response statuses |
| NEET paper view (EIE practice format) | S-18 | D | R2 | 3 | "NEET pattern" label R7 (DD-O8) |
| Tests hub (chapter tests), test instructions | S-15, S-16 | B | R3 | 3 | |
| Test result | S-19 | B | R3 | 3 | |
| Onboarding | S-04 | C | R3 | 4 | Class 8 only with CBSE 8–10 activation |
| Home, deterministic next step, weekly rhythm | S-05 | C | R3 | 4 | No new RPC; target days on device |
| Learn hub, subject, chapter pages | S-06–S-08 | B | R3 | 5 | Draft syllabus labelled |
| Progress overview, subject progress | S-21, S-22 | A/B | R3 | 5 | |
| Mistakes notebook, bookmarks, practise selected, report a problem | S-23, S-13, S-20 | D | R4 | 6 | One migration bundle + pgTAP |
| Custom builder: multi-chapter, topic filters | S-12 | D | R4 | 6 | Attempt-from-question-list RPC shared with Revise |
| Settings: profile, appearance | S-25 | C | R2 + R3 | 7 | |
| Settings: study preferences, CBSE subjects, in-app notifications, sessions | S-25, S-26 | D | R4 | 7 | One preferences migration |
| Manage exams | S-26 | C | R3 | 7 | Activation R7 |
| Password reset | S-03 | D | R4 | 7 | Hosted email provider R7 |
| Maths: format, validator, server MathML, cache | S-09, S-13, S-17, S-20 | D | R4 + R7 (DD-O13) | 8 | No migration |
| Difficulty filter | S-12 | F | R7 + calibrated data | Later | DD-P2 |
| Official sections, full-length mocks | S-15–S-19 | F | R4 + R5 + R7 | Later | DD-O8 + reviewed questions |
| CBSE board-style tests | S-15 | F | R5 + R7 | Later | DD-O14 |
| Notes, worked examples, formula sheets | S-09, S-10 | F | R5 + R7 | Later | KL licence, DD-O11 |
| Explanations shown as reviewed | S-13, S-20 | B (fixtures) | R5 or R6 + R7 | Later | |
| Recommendations, adaptive practice, engine output | S-05 | E + F | R6 + R7 | Later | EIE-06 gate, ADR-032 |
| AI tutor | — | F | R7 | Later | G-2 |
| Ads | S-05–S-07 | F | R4 + R7 | Later | DD-O5, DD-O6 |
| Sign-up, Google, guardian consent, real students | S-02, S-25 | F | R4 + R7 | Later | DD-O1–O3 |
| Email/push notifications | S-25 | F | R7 | Later | DD-O10 |
| Privacy export/delete | S-25 | F | R4 + R7 | Later | DD-O16 |
| Search | — | D | R4 | Later | Postgres FTS |
| Rank / percentile / predicted score | — | — | Not proposed | — | DD-P3 |

## 3. Migrations implied (all in implementation, none in this task)

| Stage | Migration | Why it cannot be avoided |
|---|---|---|
| 1–5 | **None** | Contexts, current context, target year, evidence, weekly days and palette states all use existing tables and APIs |
| 6 | Bookmarks, mistake resolution, question problem reports (tables + RLS + pgTAP); attempt from an explicit question list; mistakes list RPC; topic filter | New student-owned data |
| 7 | Student preferences (weekly target, CBSE subjects, practice defaults, notification settings) + in-app notification rows | Cross-device preferences |
| 8 | None | In-process cache |

## 4. Cost risks

| Risk | Mitigation |
|---|---|
| Re-running `getTrackAnalysis` on several components per page | Call once per request (React `cache`) and pass results down |
| Fetching all response events for long-time students | Measure; add a bounded RPC only if a load test shows a need |
| Autosave request volume | Debounce ≈ 800 ms; save on navigation |
| Client maths libraries | Server MathML (DD-R1) |
| Third-party scripts (analytics, ads, chat) | None (DD-R3) |
| Push/email/SMS | In-app only (DD-O10) |
| Embedding search, live classes, video, PDFs, leaderboards | Out of scope |

## 5. Consistency check (2026-12-09)

Screen ids S-01..S-27 match across the specifications, IA route table,
this file and the final plan; every DD id referenced exists in
`DESIGN_DECISIONS.md`; ADR references (010, 024, 028, 029, 032, 033, 034)
exist in `docs/DECISIONS.md`; only Markdown under
`docs/student-experience/` changed; no code, migration, package, commit
or push.
