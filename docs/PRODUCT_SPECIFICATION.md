# Product Specification

Status: **Planned** (Phase 0). Source: project owner's master specification,
2026-11-27. This document restates it as testable requirements and records
the open product questions found during Phase 0.

## 1. Vision

An AI-powered exam-preparation platform for India, starting with CBSE,
JEE Main, JEE Advanced and NEET, designed to extend to other boards and
countries later. The differentiator is a specialized educational
intelligence layer (verified knowledge + retrieval + computational
verification), not a chat wrapper.

## 2. Users

| Persona | Need |
|---|---|
| Competitive-exam aspirant (JEE/NEET, Class 11–12 + droppers) | Timed mocks, exam-pattern fidelity, weakness detection, hard practice |
| School student (CBSE, Classes 9–12 initially) | Chapter understanding, board-style practice, explanations |
| Student needing help | Step-by-step, simpler, alternative explanations; "why was I wrong" |
| Admin / content reviewer (internal) | Curriculum management, question review, content approval |

Minors are a core user group. This drives privacy, consent and advertising
constraints (see `SECURITY.md` §7).

## 3. Exam tracks — must stay separate

Each track has its own: eligible classes, subjects, syllabus version,
pattern (sections, question types, counts, duration), marking scheme
(including negative marking and partial marking), difficulty profile and
learning objectives. **None of these are hard-coded**; they are data
(`exam_patterns`, `marking_schemes`) so that annual syllabus/pattern changes
are a data update, not a code change.

Official pattern and syllabus details must be loaded from the official
source documents (CBSE curriculum, NTA information bulletins for JEE Main
and NEET, the organising IIT's brochure for JEE Advanced) with source URL,
retrieval date and version. Nothing is entered from memory.

## 4. Functional requirements

### 4.1 Authentication & profile (FR-AUTH)
- Register (email + password; phone OTP evaluated later, see open questions).
- Login, logout, password recovery, email verification.
- Profile: name, class/grade, target track(s), target exam year, preferred
  language, academic preferences.
- Secure session management (HTTP-only cookies via Supabase SSR).
- Guardian consent flow for users under 18 (see open questions).

### 4.2 Dashboard (FR-DASH)
Overall progress, subject-wise performance, weakest subject, 3–4 weakest
chapters, recent results, accuracy %, time studied, recommended next
activities, progress over time. **All figures computed from real attempts.**
Below the minimum-evidence threshold a metric shows an empty state instead
of a guess (see `AI_ARCHITECTURE.md` §8).

### 4.3 Curriculum (FR-CURR)
Hierarchy: Track → Class → Subject → Chapter → Topic → Concept. Chapters and
topics can map to multiple tracks with track-specific objectives and weight.

### 4.4 AI learning assistant (FR-TUTOR)
Ask, explain, step-by-step, simpler, alternative method, follow-ups,
practice a concept, explain why an answer was wrong. Every answer is tagged
with a confidence class: *verified from sources*, *computationally checked*,
or *generated — not verified*.

### 4.5 Practice centre (FR-PRAC)
Topic/chapter/subject-wise, difficulty-based, random, personalised
recommendations. Untimed; immediate feedback optional.

### 4.6 Examination engine (FR-EXAM)
Timed mocks, full-length, subject, chapter tests; navigation, mark for
review, review screen, submit, auto-scoring with the track's marking scheme,
detailed result analysis. **Answers autosave server-side; a refresh or
network drop never loses progress; the server clock is authoritative.**

### 4.7 Analytics (FR-ANLT)
Accuracy, correct, incorrect, unattempted, average time per question,
subject/chapter performance, historical trend. Weakness detection only with
sufficient evidence.

### 4.8 Advertising (FR-ADS)
Global and per-placement kill switch. Never during an active exam or
learning session. Limited placement at exam start (policy TBD by owner).
Ads must never be targeted using student performance data or to minors in
ways restricted by law (see `SECURITY.md`).

### 4.9 Admin (FR-ADMIN)
Curriculum CRUD, question bank with review workflow, source/licence
management, exam assembly, ads configuration, user support tools. Role
based; all admin actions audited.

## 5. Non-functional requirements

| Area | Requirement |
|---|---|
| Reliability | No lost exam answers; idempotent answer saves; exam submission exactly-once |
| Concurrency | Design target: 2,000 concurrent exam-takers on Supabase Pro without degradation (to be load-tested in Phase 12) |
| Performance | p95 page interaction < 200 ms server time for non-AI routes; tutor first token < 3 s |
| Accessibility | WCAG 2.2 AA |
| Devices | Mobile-first; usable on low-end Android over 3G-class networks |
| Privacy | India DPDP Act 2023 compliance (see `SECURITY.md`) |
| Cost | Development on free tiers; per-student AI cost tracked from day one |

## 6. Out of scope for the first release

Native mobile apps, live classes, peer chat/social features, payments
(subscriptions entity is designed but not built), languages other than
English (Hindi is the first planned addition), international boards.

## 7. Open product questions for the owner

These do not block Phase 1. Defaults in brackets are what we will assume if
there is no answer.

1. **Content source.** Where will the initial question bank and learning
   material come from: licensed publisher content, owner-authored content,
   public-domain/government material (NCERT is copyrighted; reuse terms must
   be checked), or reviewed AI-generated content? [Owner-authored + reviewed
   generated content; past official papers only after a rights check.]
2. **Classes in scope for CBSE at launch.** [11–12 first, 9–10 after.]
3. **Language.** English-only at launch? [Yes; Hindi next.]
4. **Monetisation mix.** Ads only, or freemium subscriptions too? [Ads +
   design for subscriptions later.]
5. **Age policy.** Allow under-18 sign-up with verifiable guardian consent
   (required by DPDP), or launch to 18+ only during beta? [Beta: guardian
   consent flow built before any public launch.]
6. **Phone OTP login.** Common in India, but SMS costs money. [Email first;
   phone OTP evaluated with a cost estimate in Phase 2.]
7. **Ad policy at exam start.** One skippable interstitial before the timer
   starts? [Yes, at most one, never once the timer runs.]
8. **Human reviewers.** Who reviews content and generated questions? This is
   the main non-engineering bottleneck.
