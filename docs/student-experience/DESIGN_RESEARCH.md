# Design research: reference education platforms

**Status: RESEARCH (2026-12-09).** Public sources only. No account was
created, no login, lead form, OTP or paywall was used on any platform, and
no screenshot or asset was downloaded. Where a finding comes from general
product familiarity rather than a page read in this session, it is marked
**[familiarity]** and should be re-checked before it drives a decision.
Findings from pages read this session are marked **[read]** with the link.

## 0. Method and limits

| Platform | What was accessible | What was **not** inspected |
|---|---|---|
| Khan Academy | Help-centre articles on mastery **[read]** | Logged-in learner dashboard, exercise UI (described from familiarity) |
| Brilliant | About page, public marketing pages **[read]** | Lessons behind sign-up |
| Quizlet | Help-centre pages on Learn / study paths **[read]** | Plus-only features |
| Duolingo | Duolingo blog on streak design and its A/B results **[read]** | App itself |
| Physics Wallah | Public test-series catalogue page, public exam-instruction articles **[read]** | Any logged-in screen (gated) |
| ALLEN | App Store listing and its public reviews **[read]** | Any app screen (gated; lead forms) |
| Unacademy | App Store listing, public help-centre article on Practice **[read]** | Logged-in goal page, test UI |
| NTA / JEE Advanced CBT conventions | Public explainer articles; official NEET 2026 and JEE Main 2027 bulletins already in the EIE registry quarantine **[read]** | The NTA mock-test portal itself |
| Usability research | Nielsen Norman Group on dark mode **[read]**; Next.js font docs **[read]**; MathML Core in Chromium **[read]** | — |

**Limitation:** this is a desk review, not usability testing with Indian
students. The single most valuable next research step is 5–8 moderated
sessions with real students on prototypes (needs owner approval: it
involves contacting outside people, and minors need guardian consent).

---

## 1. Platform-by-platform findings

Each section: what it does well, its UX limitations, and what EIE should
**adopt**, **adapt** or **avoid**, with the reason.

### 1.1 Khan Academy

- **Does well.** A transparent mastery model: each skill is *Not started →
  Attempted → Familiar → Proficient → Mastered*, levels move up and down
  with performance, and course mastery is "the percentage of skills that
  are Proficient or Mastered" **[read]** ([support article](https://support.khanacademy.org/hc/en-us/articles/115002552631)).
  Course → unit → lesson → skill hierarchy is clear; after quizzes and
  unit tests it shows which skills levelled up or down **[read]**. Calm,
  content-first layout; strong accessibility culture **[familiarity]**.
- **Limitations.** Mastery is computed from very few items per skill, so
  levels can feel arbitrary; the 2025 "reimagined" experience removed
  Course Mastery from some views, which confused users (help article title:
  *"Why don't I see Course Mastery in the reimagined Khan Academy
  experience"*) **[read]**. Not exam-pattern oriented.
- **Adopt:** a named, visible progress vocabulary per chapter, and a
  post-activity "what changed" summary.
- **Adapt:** EIE must not call anything "mastered" from 3–4 answers. Use
  **evidence states** tied to the approved threshold (15 first-attempt
  answers across ≥ 3 sessions per chapter): *Not started → Practising →
  Evidence building (n/15) → Enough evidence* — accuracy shown only with
  its n.
- **Avoid:** silently changing how progress is computed; students lose
  trust. Any change to the evidence rules is versioned and explained.

### 1.2 Brilliant

- **Does well.** Learning by doing: short interactive problems with
  immediate feedback, increasing difficulty, visual explanations; the
  stated goal is learning people do "voluntarily" each day **[read]**
  ([about](https://brilliant.org/about/)). Very high craft in typography,
  illustration and motion restraint **[familiarity]**.
- **Limitations.** Content is bespoke and expensive to produce; not mapped
  to any Indian syllabus; little exam rehearsal.
- **Adopt:** the "one problem at a time, feedback immediately, then the
  idea" rhythm for **practice mode**.
- **Adapt:** Brilliant's interactivity needs authored interactive content;
  EIE has none. Start with high-quality static worked examples (when
  reviewed) and add interactivity only where it teaches.
- **Avoid:** decorative illustration as filler; it raises content cost and
  page weight on slow networks.

### 1.3 Quizlet

- **Does well.** Learn mode builds a study path from a goal; progress syncs
  across devices; the user can reset path progress **[read]**
  ([study path](https://help.quizlet.com/hc/en-ca/articles/360048314692-Setting-up-a-study-path)).
  Fast, low-friction retrieval practice **[familiarity]**.
- **Limitations.** Key features behind a subscription; user-generated
  sets vary in accuracy (no review) **[familiarity]** — exactly the trust
  problem EIE avoids.
- **Adopt:** student-controlled reset and "start over" for a practice set;
  cross-device continuity.
- **Adapt:** flashcard-style revision fits **formula recall and NCERT
  facts** only once those are reviewed (KL licence pending).
- **Avoid:** unreviewed user-generated content in a student path.

### 1.4 Duolingo

- **Does well.** The best-documented habit design. Its own A/B test:
  separating the streak (one lesson extends it) from the daily goal
  raised Day-14 retention 3.3 % and the share of daily learners on a
  streak by 10.5 %; learners with "intense" goals were *less* likely to
  keep a streak **[read]** ([Duolingo blog](https://blog.duolingo.com/improving-the-streak)).
- **Limitations.** Streak loss-aversion, leagues and notifications are
  engagement mechanics; critics argue they reward showing up over
  learning **[familiarity]**. Childish tone does not fit EIE.
- **Adopt:** the **lesson** of the data, not the mascot: keep the
  consistency bar low and separate it from the amount studied.
- **Adapt:** replace a fragile daily streak with a **weekly study rhythm**
  (days studied this week against a student-chosen target, e.g. 5 of 7),
  which tolerates a missed day before an exam or a school function.
- **Avoid:** leagues, XP, gems, guilt notifications, mascots.

### 1.5 Physics Wallah (PW)

- **Does well.** Test series organised by exam and class, advertising
  "exam-pattern mock tests", PYQs, "sectional and topic-wise tests",
  solutions and performance analytics with "State and All India rank";
  Hindi and English **[read]** ([test series](https://www.pw.live/test-series)).
  Its public articles explain the JEE Advanced CBT palette and buttons
  clearly **[read]** ([CBT instructions](https://www.pw.live/iit-jee/exams/jee-advanced-2026-cbt-exam-instructions)).
  Affordability and teacher-led trust **[familiarity]**.
- **Limitations.** Navigation is commerce-first (batches, passes, store,
  offline centres in the same menus) **[read]**; purchase CTAs compete
  with study; heavy video-first app **[familiarity]**.
- **Adopt:** the test taxonomy — chapter tests → part/unit tests → full
  mocks — and exam-and-class organisation.
- **Adapt:** All-India rank needs a real, large cohort; EIE shows **no
  rank or percentile** until a real cohort exists and the owner approves
  how it is computed.
- **Avoid:** mixing purchase and study navigation; promotional banners in
  study surfaces (also an EIE rule).

### 1.6 ALLEN (digital)

- **Does well.** Per its store listing: "1 lakh+ chapter-wise previous year
  questions with solutions", 2 lakh+ practice questions, mock tests with
  analyses, flashcards, interactive notes and "improvement booklets based
  on your mistakes" **[read]** ([App Store](https://apps.apple.com/in/app/id6449251524)).
  The mistake-booklet idea is strong.
- **Limitations** (from public reviews on the listing) **[read]**:
  inconsistent difficulty labels in custom practice ("some 'Easy'
  questions being hard"), lectures not grouped under chapters, buggy PDF
  viewer, unexpected sign-outs. Each maps to an EIE risk.
- **Adopt:** a **mistakes notebook** built automatically from wrong first
  attempts, revisitable by chapter.
- **Adapt:** difficulty filters only once difficulty is **calibrated**
  (current values are `heuristic`); until then hide difficulty from
  students rather than mislabel it.
- **Avoid:** PDF-first notes (poor on phones, inaccessible); session loss
  during study (EIE must autosave and recover).

### 1.7 Unacademy

- **Does well.** "Goal" model: the student picks an exam goal and the app
  is scoped to it; Practice lives in a Self Study tab: subject → topic →
  concept **[read]** ([help](https://unacademy.com/helpcenter/category/81000187579/article/81000382735)).
  Mock reports with topic-wise breakdown and percentile **[read]**
  ([App Store](https://apps.apple.com/in/app/unacademy-learner-app/id1342565069)).
- **Limitations.** Public reviews mention persistent sales calls and poor
  technical support **[read]**; live-class-centric product makes self
  study secondary **[familiarity]**.
- **Adopt:** **goal scoping** — EIE's "current study context" (one track,
  one class) scopes Learn, Practice, Tests and Progress.
- **Adapt:** allow more than one context (e.g. CBSE 12 + NEET) with an
  explicit switcher, never a blended view.
- **Avoid:** sales pressure; lead capture; percentile without a cohort.

### 1.8 Exam interfaces (NTA, IIT JEE Advanced) — functional reference

- NTA CBT palette semantics: **not visited**, **not answered**,
  **answered**, **marked for review**, **answered and marked for review**;
  answered-and-marked questions are evaluated in JEE Main **[read]**
  ([explainer](https://engineering.careers360.com/articles/jee-main-question-answer-coloured-button-meaning)).
  JEE Advanced uses equivalent states, *Save & Next*, *Mark for Review &
  Next*, and auto-submits at time-out **[read]** (PW article above).
- Official patterns from the registered bulletins **[read]**: **JEE Main
  2027 Paper 1** — CBT, per subject 20 MCQs (Section A) + 5 numerical-value
  questions (Section B), 75 questions in all, 3 hours. **NEET (UG) 2026**
  — **pen and paper**, 180 compulsory MCQs (Physics 45, Chemistry 45,
  Biology 90), 720 marks, 180 minutes. **JEE Advanced** — two CBT papers of
  3 hours, MCQ (single and multiple correct, some with partial marking),
  numerical, integer and matching types. *These are research notes; EIE's
  exam configurations remain the system of record and need owner
  confirmation before mocks (ADR-033).*
- **Adopt:** the palette **semantics**, button order and auto-submit
  behaviour, so practice transfers to exam day.
- **Adapt:** add shape and text to every palette state (colour alone fails
  WCAG 1.4.1); keep EIE's calm visual styling; offer a **paper-style** NEET
  mode (scrolling booklet + answer grid) because NEET is not a CBT.
- **Avoid:** copying any portal's visual design, logos or wording beyond
  functional labels students must recognise.

### 1.9 Additional references (distinct contributions)

| Reference | Contribution | Basis |
|---|---|---|
| Nielsen Norman Group, dark mode | Light text-on-dark performs worse for most readers; offer dark as an option, follow the OS setting; don't default to it | **[read]** ([nngroup](https://www.nngroup.com/articles/dark-mode/)) |
| Next.js `next/font` | Google/local fonts are downloaded at build time and self-hosted; "No requests are sent to Google by the browser" | **[read]** ([docs](https://nextjs.org/docs/app/api-reference/components/font)) |
| MathML Core in Chromium | Shipped in Chrome 109 (2023); native math rendering now in all major engines, which makes MathML the accessible target format | **[read]** ([Igalia](https://www.igalia.com/2023/01/10/Igalia-Brings-MathML-Back-to-Chromium.html)) |

---

## 2. Cross-platform synthesis

### 2.1 Patterns to adopt (with reason)

| Pattern | From | Why for EIE |
|---|---|---|
| Goal/track scoping of the whole app | Unacademy, PW | Enforces track separation (CLAUDE.md §5.4) and reduces cognitive load |
| Transparent progress vocabulary + "what changed" after activity | Khan Academy | Builds trust; fits evidence-honest analytics |
| One question at a time with immediate feedback in practice | Brilliant | Retrieval practice with feedback is the core learning loop |
| Separate low-bar consistency from study amount | Duolingo (measured) | The only motivation pattern here with published A/B evidence |
| Mistakes notebook from wrong answers | ALLEN | Turns analytics into an action; cheap (derived from existing responses) |
| Chapter test → unit test → full mock ladder | PW, ALLEN | Matches how Indian students prepare |
| Exam palette semantics and auto-submit | NTA, IIT | Exam-day transfer |

### 2.2 Patterns to adapt

| Pattern | Adaptation | Why |
|---|---|---|
| Mastery levels | Evidence states with n shown | Avoids false certainty; uses the APPROVED chapter threshold |
| Daily streak | Weekly rhythm (x of target days) | Less fragile, less anxious; same consistency benefit |
| Difficulty filter | Hidden until difficulty is calibrated | ALLEN reviews show the cost of wrong labels |
| Flashcards | Only for reviewed formulas/facts | KL licence pending; no unreviewed content |
| CBT palette | Colour + shape + text, keyboard shortcuts | WCAG 1.4.1, 2.1.1 |

### 2.3 Patterns to avoid

Leaderboards, XP/coins/gems, All-India rank or rank prediction without a
real cohort, mascots and confetti, guilt notifications, sales calls and
lead capture, promotional banners inside study, PDF-only notes, video
autoplay, purple-gradient "AI" aesthetics, card-on-card dashboards.

### 2.4 Gaps none of the references fill (EIE's opportunity)

1. **Visible content status** (reviewed / unreviewed / synthetic /
   unofficial marking) — no reference shows provenance to students.
2. **Evidence thresholds** on weakness labels.
3. **Strict multi-track separation** for students doing boards and an
   entrance exam together.
4. **NEET as a paper exam** — most platforms simulate NEET as a CBT.
5. **Accessible math** (MathML with spoken output) in exam practice.
