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
of a guess. "Weakest subject" and "weakest chapters" follow the weakness
framework in §4.7: they appear when enough evidence exists, and otherwise
the panel shows an informative empty state.

### 4.3 Curriculum (FR-CURR)
Hierarchy: Track → Class → Subject → Chapter → Topic → Concept. Chapters and
topics can map to multiple tracks with track-specific objectives and weight.

### 4.4 AI learning assistant (FR-TUTOR)
Ask, explain, step-by-step, simpler, alternative method, follow-ups,
practice a concept, explain why an answer was wrong. Every answer is tagged
with a confidence class: *verified from sources*, *computationally checked*,
or *generated — not verified*.

Acceptance: no model or routing configuration ships until it meets the
thresholds of the evaluation framework (`AI_ARCHITECTURE.md` §3) on the
held-out EIE-Bench test set (≈ 860 items, approved 2026-11-27). The
framework measures mathematical correctness, scientific reasoning,
explanation quality, hallucination rate, curriculum alignment, latency and
inference cost against human-reviewed reference answers. Accuracy is
reported separately for every exam track, subject, difficulty level and
question type.

The error rate among answers labelled *verified* or *computed* has an
**engineering target of ≤ 0.5 %**. It is a target, not a guarantee, and
is never presented to students or in marketing as a guarantee. Every
report of it states the sample size and the 95 % confidence interval.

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
subject/chapter performance, historical trend.

Weakness detection (full method in `AI_ARCHITECTURE.md` §8) must:
- combine accuracy, attempt count, question difficulty, time taken,
  performance consistency and historical improvement;
- apply minimum evidence before any ranking or label: at least 8 items
  over 2 sessions for a concept, about 15 items over 3 sessions for a
  chapter, 40 items over 4 sessions for a subject (owner-approved);
- when enough evidence exists, the dashboard shows the weakest subject and
  the 3–4 weakest chapters, each with its confidence level and evidence;
- when evidence is insufficient, show an informative empty state that
  says what is missing (for example "Answer 6 more Electrostatics
  questions in another session to see this chapter's analysis"), never a
  guessed weakness;
- report one of four confidence levels (Insufficient, Low, Moderate,
  High), and use the words "focus area" only at Moderate or High;
- show the evidence behind every label in plain language;
- keep tracks separate (a JEE Advanced result does not make a student
  weak for CBSE).

### 4.8 Advertising (FR-ADS)
Advertising is a separate, feature-flagged module with a mandatory global
kill switch and mandatory per-placement switches. **Ads never interrupt an
active learning session, a practice session or an examination.** The server decides the context of
every page; the client cannot opt itself into ads.

Placement policy (owner decision, 2026-11-27). Ads are only ever allowed
where this table says so; every other page has no ads.

| Context | Pages | Ads |
|---|---|---|
| Dashboard | Student home / dashboard | **Allowed** in fixed, clearly labelled slots. No pop-ups, interstitials, autoplay audio or layout shifts. Max 2 slots. |
| Curriculum browsing | Track, subject, chapter and topic listings (choosing what to study, not studying it) | **Allowed**, same slot rules. |
| Active lesson | Reading or watching learning material, and tutor conversations | **None.** Ad code is not loaded. |
| Practice session | Any practice set, from the first question until the student leaves it, including immediate feedback and solution views | **None.** Ad code is not loaded. |
| Before a chapter or subject test | The instructions screen, before the timer starts | **Off by default.** A limited placement (at most one static or skippable ad, never with sound, never consuming exam time) may be enabled later only by an explicit owner decision per placement. |
| Before a full-length mock exam | The instructions screen | **None, ever.** |
| Active examination | From the moment the timer starts until submission is confirmed, including the review-before-submit screen | **None, ever.** Ad code is not loaded. |
| All other pages | Results, detailed solution review, profile, settings, sign-up and login | **None** until the owner decides otherwise (detailed review counts as learning and stays ad-free). |

Controls: a global kill switch and a switch per placement are both
mandatory, and both default to off in every new environment.

Privacy and age restrictions:
- Students under 18, or of unknown age: **contextual, non-personalised ads
  only**, with no behavioural tracking or profiling (required by the DPDP
  Act for children). Adults get personalised ads only with explicit
  consent, and can withdraw it.
- **No targeted advertising based on student performance**: ads never use
  scores, weaknesses, tutor conversations, or any academic data.
- Minors and users of unknown age get every restriction that applies to
  children under the DPDP Act (and any stricter ad-network or platform
  policy), not just the ones listed here. Until a lawyer confirms the
  rules, unknown age is treated as under 18.
- Blocked categories: gambling and betting, real-money gaming, alcohol,
  tobacco and vaping, dating, weight-loss and cosmetic procedures, crypto
  and trading schemes, adult content, and political ads.
- Only ad networks that support child-directed and non-personalised
  request flags may be integrated (chosen in a later ADR).
- Frequency cap: at most 6 ad impressions per hour per student, and at most
  one pre-test ad per test if that placement is ever enabled.
- Ad scripts must not slow learning pages (they are not loaded there) and
  must pass the Content Security Policy.

### 4.9 Admin (FR-ADMIN)
Curriculum CRUD, question bank with review workflow, source/licence
management, exam assembly, ads configuration, user support tools. Role
based; all admin actions audited. The content review screens of §4.10 are
part of the admin dashboard.

### 4.10 Content acquisition, validation and human review (FR-CONTENT)
Full design: `CONTENT_PIPELINE.md`.

- Every item passes, in order: **Acquisition → Source verification →
  Curriculum mapping → Automated validation → Human review → Approval →
  Publication**, followed by monitoring after publication.
- Every item has one permanent origin: *official examination question*,
  *licensed content*, *owner-authored*, or *AI-generated*. Copyright and
  licence status must be cleared before an item can be reviewed.
- Initial content strategy (owner decision, 2026-11-27), in this order:
  owner-authored questions and explanations; AI-generated questions after
  independent validation and human review; official syllabus documents
  with source references; official previous papers only after rights
  verification; licensed content where commercially viable.
- **NCERT and all other third-party material are never assumed to be
  freely reusable commercially.** Each needs a recorded rights decision.
- Only official examination questions may carry an exam/year reference.
- **AI-generated questions are never published without passing automated
  validation and two independent human approvals**, and never as official
  questions.
- Reviewers have defined roles (contributor, reviewer, senior reviewer,
  rights manager, content admin), cannot review their own work, and
  complete a checklist: blind solve and answer verification, question
  review, explanation review, duplicate decision, curriculum-mapping
  verification, and an approve/request-changes/reject decision with a
  reason.
- All content is versioned with full revision history; exams keep the
  version they used; every action is in an append-only audit log.

## 5. Non-functional requirements

| Area | Requirement |
|---|---|
| Reliability | No lost exam answers; idempotent answer saves; exam submission exactly-once |
| Concurrency | **Design and test objective, not an assumed capability:** 2,000 concurrent exam-takers. Capacity is only claimed after it is measured with the load tests in `TESTING.md` §5. **Critical acceptance criteria (must hold, owner-approved):** zero lost answers, idempotent answer saves, exactly-once submission, and reliable recovery after network interruptions. Supporting criteria: answer-save p95 ≤ 300 ms and p99 ≤ 800 ms, submit p95 ≤ 1.5 s, error rate < 0.1 %, 100 % scoring correctness, database CPU ≤ 70 % sustained. If a test falls short, the measured capacity is recorded and the gap becomes a work item. |
| Performance | p95 page interaction < 200 ms server time for non-AI routes; tutor first token < 3 s |
| Accessibility | WCAG 2.2 AA |
| Devices | Mobile-first; usable on low-end Android over 3G-class networks |
| Privacy | India DPDP Act 2023 compliance (see `SECURITY.md`) |
| Cost | Development on free tiers; per-student AI cost tracked from day one. Cost estimates and their assumptions are in `DEVELOPMENT_ROADMAP.md` §3, and every figure there is labelled as an estimate until checked against official pricing. |

## 6. Out of scope for the first release

Native mobile apps, live classes, peer chat/social features, payments
(subscriptions entity is designed but not built), languages other than
English (Hindi is the first planned addition), international boards.

## 7. Open product questions for the owner

These do not block Phase 1. Defaults in brackets are what we will assume if
there is no answer.

1. ~~Content source.~~ **Decided 2026-11-27:** see §4.10 (initial content
   strategy).
2. **Classes in scope for CBSE at launch.** [11–12 first, 9–10 after.]
3. **Language.** English-only at launch? [Yes; Hindi next.]
4. **Monetisation mix.** Ads only, or freemium subscriptions too? [Ads +
   design for subscriptions later.]
5. **Age policy.** Allow under-18 sign-up with verifiable guardian consent
   (required by DPDP), or launch to 18+ only during beta? [Beta: guardian
   consent flow built before any public launch.]
6. **Phone OTP login.** Common in India, but SMS costs money. [Email first;
   phone OTP evaluated with a cost estimate in Phase 2.]
7. ~~Ad policy at exam start.~~ **Decided 2026-11-27:** see §4.8. Still
   open: whether to enable the limited pre-test placement for chapter and
   subject tests (off until decided), and whether results pages may carry
   ads (off until decided).
8. **Human reviewers.** Recruitment and staffing are handled separately by
   the owner and are **not a dependency of Phase 1** (or of any engineering
   work). They are needed before content can be published and before
   EIE-Bench is complete (≈ 860 items, two independent reviews each).
9. **Evaluation thresholds.** Confirm or change the per-track accuracy and
   quality thresholds in `AI_ARCHITECTURE.md` §3.5.
10. ~~Weakness thresholds.~~ **Approved 2026-11-27** (≈ 15 items over 3
    sessions per chapter); tuning only with the validation in
    `AI_ARCHITECTURE.md` §8.6.
11. **Load-test environment.** The 2,000-user test needs a staging
    database on the same tier as production (estimated in
    `DEVELOPMENT_ROADMAP.md` §3.2). Approve that spend in Phase 12, or test
    only against local hardware first.
12. **Legal review.** DPDP compliance, ad rules for minors and reuse of
    official past papers need a lawyer's confirmation before public launch.
