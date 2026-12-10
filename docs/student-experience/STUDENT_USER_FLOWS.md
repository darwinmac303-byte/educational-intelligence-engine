# Student user flows

**Status: PROPOSAL.** Flows describe the intended experience. Each flow
lists what exists today (class A–F) and what each step depends on. Screen
ids (S-xx) refer to `STUDENT_SCREEN_SPECIFICATIONS.md`; routes to
`STUDENT_INFORMATION_ARCHITECTURE.md` §3.

---

## F1. Account creation and sign-in

**Today:** email + password sign-in works (A). Registration is closed by
design (F, PF-3). Google sign-in is coded but needs the owner's OAuth
client (F). No password recovery (D). Real students are not allowed until
the owner approves the security review and a consent flow (F).

```mermaid
flowchart TD
  A[Landing /] --> B{Has account?}
  B -- yes --> L[/login: email + password/]
  B -- no --> R[/signup/]
  R --> RC{Registration open?<br/>auth.registration flag}
  RC -- closed (today) --> RN[Notice: EIE is invite-only for now.<br/>Enter invite code - when PF-3 invite path exists]
  RC -- open (owner decision) --> RF[Email, password, or Continue with Google*]
  RF --> AGE{Age ≥ 18?}
  AGE -- no --> GC[Guardian consent step<br/>BLOCKED: DPDP design + owner/legal decision]
  AGE -- yes --> V[Verify email]
  GC --> V
  V --> O[/onboarding/]
  L --> LOK{First sign-in or onboarding incomplete?}
  LOK -- yes --> O
  LOK -- no --> H[/dashboard Home/]
  L -. forgot password .-> PR[/reset-password/ - proposed/]
```

\* Google button is hidden, not disabled, until the OAuth client exists
(a disabled social button reads as broken).

**Error handling.** Wrong password: one generic message ("Email or
password is incorrect") to avoid account enumeration. Unverified email:
"Check your inbox" with resend (rate-limited). Network failure: inline
retry; the form keeps its values.

## F2. Onboarding (≤ 90 seconds, at most 4 steps)

Principle: ask only what changes what the student sees on day one.
Everything else is optional and editable later.

```mermaid
flowchart TD
  S0[Step 1: What are you preparing for?<br/>multi-select of ACTIVE tracks only] --> S1
  S1[Step 2: Your class<br/>classes offered = rows in public.classes; skipped if only JEE Adv] --> S4
  S4[Step 3 optional: target exam year per track and weekly study days<br/>'Skip for now' is equally prominent]
  S4 --> D[Home with context set; first-run empty states]
  S0 -. no active context .-> NA[Honest screen: no exam track is open yet.<br/>Public syllabus link. Sign out.]
```

| Step | Field | Stored in | Exists? |
|---|---|---|---|
| 1 | Contexts (tracks); first chosen becomes current | `student_track_enrollments` (`is_primary`) | C (service exists; no active track) |
| 2 | Class | `profiles.class_level` | C (9–12, dropper; class 8 is added only with CBSE 8–10 activation) |
| 3 | Target exam year | `student_track_enrollments.target_year` | A (column exists) |
| 3 | Weekly study days | This device only in Stages 1–6; server-side with Stage 7 preferences | D |
| — | CBSE subject subset | Deferred to Stage 7 (all mapped subjects shown until then) | D |
| — | Display name, date of birth, language | `profiles` | C (collected later in Settings, or at sign-up when consent flow exists) |
| — | Onboarding done | `profiles.onboarding_completed_at` | A (column exists) |

**Not asked at onboarding:** school, city, coaching institute, phone
number, marks, rank goals, learning style, "how did you hear about us".
None changes the first session, and several are personal data EIE does
not need (data minimisation, DPDP).

**Changing preferences later.** `/settings/exams` adds or removes
contexts and sets the current one; class is changed in the profile.
Changing class (e.g. 11 → 12 in April) re-scopes the CBSE context; earlier
attempts stay in History under their class and are not counted toward the
new class. Nothing moves across contexts automatically.

## F3. Daily return: "What should I do next?"

```mermaid
flowchart TD
  H[Home] --> Q{Any in-progress attempt?}
  Q -- yes --> C1[Primary card: Resume 'Kinematics practice', 6 of 10 answered]
  Q -- no --> Q2{Chapter in progress in current context?}
  Q2 -- yes --> C2[Primary: Continue chapter X - next unpractised topic]
  Q2 -- no --> Q3{Unrevisited mistakes ≥ 5?}
  Q3 -- yes --> C3[Primary: Review 7 mistakes from this week]
  Q3 -- no --> C4[Primary: Start with a chapter - pick from Learn]
```

The rule is deterministic and shown to the student ("Why this? You
stopped here on Tuesday."). It is **not** a recommendation model and uses
no preliminary weakness result (owner rule 2026-11-29: preliminary
results never drive recommendations automatically).

## F4. Learn

```mermaid
flowchart LR
  L[Learn hub: subjects in context] --> S[Subject: units → chapters with evidence state]
  S --> C[Chapter: overview, topics, formula sheet, practice, chapter test]
  C --> T[Topic: notes / worked examples IF reviewed]
  T --> P[Practise this topic]
  C --> P2[Practise this chapter]
  T --> B[Bookmark]
```

| Step | Exists? | Dependency |
|---|---|---|
| Subject and chapter lists | B (draft syllabi via `/api/v1/curriculum/*`) | Owner confirmation of syllabi for "confirmed" label |
| Chapter evidence state per student | D | Backend aggregate over `attempt_responses` per chapter (RPC) |
| Topic notes, worked examples, formula sheets | F | No reviewed content; KL licence for KL-derived text; two human approvals |
| Bookmark | D | New table + RLS |
| Topic-level practice | D | Attempt filter by topic (backend: schema has subject and chapter only) |

When content is missing the topic page says so plainly ("Notes for this
topic are not available yet. You can still practise it.") and never shows
draft KL text.

## F5. Practice session

```mermaid
sequenceDiagram
  participant St as Student
  participant UI as Practice runner
  participant API as /api/v1
  St->>UI: Choose chapter, 10 questions
  UI->>API: POST /attempts (mode=practice, chapter)
  API-->>UI: attempt frozen at start
  loop each question
    St->>UI: select answer
    UI->>UI: draft kept locally (sessionStorage)
    St->>UI: Check answer
    UI->>API: PUT response (clientSeq, timeSpent)
    API-->>UI: correct / not correct + reviewed key + explanation if approved
    St->>UI: Bookmark? Next
  end
  St->>UI: Finish
  UI->>API: POST submit
  UI-->>St: Summary: x/10, by topic, mistakes saved to Revise
```

Exists today (B): start, check, key, explanation where the fixture has
one, submit, result. Proposed: summary page, mistakes saved to Revise,
bookmark, "retry wrong answers" (new attempt from the wrong questions),
local draft persistence.

**Retry rule.** A retry is a new attempt; first-attempt evidence is never
overwritten (analytics already count first attempts only).

## F6. Timed test and mock examination

```mermaid
stateDiagram-v2
  [*] --> Instructions
  Instructions --> InProgress: Agree + Start (server sets deadline)
  InProgress --> InProgress: answer / save & next / mark / clear / navigate (autosave)
  InProgress --> Interrupted: tab closed, network lost, device off
  Interrupted --> InProgress: reopen before deadline (resume prompt)
  Interrupted --> AutoSubmitted: deadline passes
  InProgress --> ConfirmSubmit: Submit
  ConfirmSubmit --> InProgress: Go back
  ConfirmSubmit --> Submitted: Confirm
  InProgress --> AutoSubmitted: timer reaches 0
  Submitted --> Result
  AutoSubmitted --> Result
  Result --> AnswerReview
```

| Behaviour | Today | Proposed |
|---|---|---|
| Server deadline, auto-submit | A (`deadline_at`, client offset) | Keep |
| Palette: answered / marked | B (answered, marked ring) | Five states from **existing** data: no response row = not visited; status `visited` = not answered (an empty save is sent when a question is first opened); `answered`; `marked`; `answered_marked`. Shape + text on each |
| Save and next, Mark for review, Previous/Next | A | Add *Clear response* (= save an empty answer through the existing API, status returns to `visited`) and *Mark for review & next* |
| Subject grouping in the palette | D | Group by each question's subject (existing data) — EIE practice format |
| Official sections (e.g. Section A/B) and per-section rules | F | Needs a confirmed ADR-033 configuration and section data on attempt questions (backend) |
| Autosave | A on each save action; drafts not saved until Save | Save every answer change (debounced) + local queue when offline |
| Resume after reload | A (responses reload from server) | Explicit resume prompt with time left |
| Submit confirmation | A (simple) | Dialog with counts: answered, not answered, marked, not visited |
| Late answers after deadline | Server rejects | Keep; OPEN owner item (answers made before deadline but delivered after deadline + grace) |
| NEET paper-style view | D | Scrolling booklet + answer grid; same grading; labelled "EIE practice format", not "NEET pattern", until a configuration is confirmed |
| CBSE board-style paper | F | Subjective questions need self-marking against a reviewed marking scheme; not designed for grading |
| Full-length mocks | F | Owner-confirmed patterns (ADR-033) + enough reviewed questions |

**Interruption handling.** If the browser closes, the server clock keeps
running (exam integrity, already enforced). On return, Home and the
attempt page show "Your JEE Main test is still running: 1 h 12 min left.
Resume". Answers saved locally but not yet sent are replayed in order
using `clientSeq` (idempotent API, already supported).

## F7. Results and analysis

```mermaid
flowchart TD
  R[Result: score / max, marking scheme named, official or unofficial] --> R1[Attempted, correct, incorrect, unanswered]
  R --> R2[Per subject / section: score, accuracy, time]
  R --> R3[Time per question distribution]
  R --> R4[Chapter rows: n answered this test - no weak label from one test]
  R --> AR[Answer review: filter Wrong / Unanswered / Marked / All]
  AR --> M[Add to Revise automatically for wrong answers]
  R --> P[Progress: trend across tests in this context]
```

Rules: no rank, percentile or predicted score (no cohort). One test never
labels a chapter weak; it contributes evidence toward the chapter
threshold shown in Progress. Synthetic or unreviewed questions are
labelled on the result.

## F8. Progress

```mermaid
flowchart LR
  P[Progress overview: context] --> C[Coverage: chapters practised / total]
  P --> A[Accuracy trend: tests over time with n]
  P --> W[Confirmed: chapters with ≥15 first-attempt answers and ≥3 sessions]
  P --> PR[Preliminary 'lowest so far' - labelled, never drives Home]
  P --> N[Still building evidence: n of 15 answers, sessions of 3]
  W --> CH[Chapter → practise again]
```

All three blocks come from one existing call (`getTrackAnalysis`:
`chapters`, `weakestChapters`, `preliminaryChapters`, `nextEvidence`).
While questions are synthetic or unreviewed, the whole page carries the
**Unvalidated** label ("Based on synthetic practice questions").

## F9. Revise (mistakes and bookmarks)

Wrong first answers enter **Mistakes** automatically (derived from
`attempt_responses`, no new table needed for the list itself; a
"resolved" mark needs one). Bookmarks are explicit. From Revise the
student can start a practice attempt made of selected mistakes
(backend: attempt from a list of question ids).

## F10. Profile and settings

```mermaid
flowchart LR
  A[Account menu] --> S[Settings]
  S --> S1[Profile: name, date of birth*, language]
  S --> S2[Exams: contexts, class, CBSE subjects]
  S --> S3[Study: weekly target days, target year, practice defaults]
  S --> S4[Notifications: in-app only for now]
  S --> S5[Appearance: theme, text size, reduced motion]
  S --> S6[Security: password, sign-in methods, sign out other sessions]
  S --> S7[Privacy: what we store, download my data, delete account - request flow]
```

\* Date of birth drives the minor/guardian rules; changing it after
consent may need re-verification (owner/legal decision DD-O3).

## F11. Errors, slow networks and recovery (cross-cutting)

| Situation | Behaviour |
|---|---|
| Slow page load | Server-rendered shell + skeletons that match final layout; no spinner-only screens |
| Save fails in practice | Inline "Not saved. Retry" on the question; answer kept locally |
| Save fails in exam | Small persistent banner "Offline: answers saved on this device, will sync"; queue replays with `clientSeq`; never blocks answering |
| Submit fails | Keep the dialog open with "Try again"; the server auto-submits at the deadline anyway |
| Session expired | Return to `/login?next=…`; in an exam, show "Sign in again to continue; your time is still running" |
| Unknown route | Calm 404 with links to Home and Learn |
| Server error | Calm error page with a retry and a reference code (no stack trace) |
