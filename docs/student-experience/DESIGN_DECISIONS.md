# Student experience design decisions

**Status: every item here is a RECOMMENDATION or an OPEN question.
Nothing in this file is approved.** Owner approval is recorded only by the
owner, individually, by id (the project's rule: missing answers never
imply approval; merging a document accepts nothing). Labels:

- **RECOMMENDED** — engineering/design recommendation; can proceed as a
  default *only* where it changes no owner policy and is reversible.
- **OWNER DECISION** — cannot proceed without the owner.
- **OPEN** — needs more evidence; no recommendation yet or a provisional
  one.

## 1. Recommended decisions

### Product

| Id | Decision | Alternatives considered | Reasoning |
|---|---|---|---|
| DD-P1 | **Weekly study rhythm** ("3 of 5 days this week") instead of a daily streak; daily amount tracked separately and optional | Daily streak with freeze; no consistency feature | Duolingo's own A/B data: decoupling the consistency bar from study amount improved retention; a weekly target tolerates exam-week and festival gaps and reduces anxiety for minors. Supersedes the "streak of study days" in `PLATFORM_ARCHITECTURE.md` §2.3 (a design proposal, not an owner decision) |
| DD-P2 | **Hide difficulty** from students until difficulty is `calibrated` from real responses | Show heuristic difficulty labelled "estimated"; show authored difficulty | All current values are `heuristic`; ALLEN's public reviews show the trust cost of wrong "Easy" labels |
| DD-P3 | **No rank, percentile, predicted score or college predictor** | Percentile among EIE users; rank vs synthetic cohort | No real cohort exists; any such number would be fabricated (CLAUDE.md §5.2–5.3). Revisit only with real users and an owner-approved method |
| DD-P4 | Home "next step" is a **visible deterministic rule** (resume → continue chapter → revise mistakes → start chapter) | Engine recommendation; no suggestion | Recommendations are blocked (EIE-06 gate, owner rule on preliminary results); a transparent rule still answers "what next" |
| DD-P5 | **Evidence states** per chapter (Not started / Practising / Building evidence n of 15 / Enough evidence) instead of "mastery" | Khan-style mastery levels; percent complete | Uses the APPROVED chapter threshold (15 first-attempt answers, ≥ 3 sessions); avoids false certainty |
| DD-P6 | **Mistakes notebook** built automatically from wrong first attempts | Manual bookmarks only | Converts analytics into action; derived from existing data; low cost |
| DD-P7 | **NEET paper-style mode** as the default view for NEET-pattern tests; CBT view optional | CBT-only for all tracks | Official NEET (UG) 2026 bulletin: pen-and-paper, 180 questions in 180 minutes |
| DD-P8 | Keep existing URLs (`/dashboard`, `/practice`, `/attempts/[id]`); label `/dashboard` as "Home" | Rename to `/home` | Avoids breaking e2e tests and links; label is what students see |
| DD-P9 | For signed-in students, **Learn** replaces the "Syllabus" nav item; **Tests** absorbs "Mock exams" | Keep both | Fewer top-level items (5 on mobile); public `/curriculum` stays for signed-out users |
| DD-P10 | Onboarding asks **at most four** questions; date of birth, school, phone are not onboarding questions | Long profile wizard | Data minimisation; faster first session. Date of birth collection point depends on DD-O3 |
| DD-P11 | Retry creates a **new attempt**; first-attempt evidence is immutable | Overwrite answers on retry | Analytics already count first attempts only; keeps evidence honest |
| DD-P12 | Progress shows **confirmed** and **preliminary** results in separate, labelled blocks; Home shows confirmed only; everything computed from synthetic or unreviewed questions carries an **Unvalidated** label | Single blended list | Owner rule 2026-11-29; CLAUDE.md §5.3 |
| DD-P13 | **Study context = one `student_track_enrollments` row**; CBSE context takes its class from the profile (one CBSE context; dropper has none); JEE/NEET contexts have no class; max four (one per track, existing unique constraint); current context = existing `is_primary` | Context per (track, class) with a new table; cookie for current context | Uses existing schema (no migration); resolves the CBSE vs JEE/NEET and four-context questions |
| DD-P14 | Exam UI ships in **EIE practice format**; official pattern details (sections, counts, evaluation of answered-and-marked) appear only from a published, owner-confirmed ADR-033 configuration | Hard-code bulletin patterns | Keeps proposals separate from confirmed patterns (DD-O8) |

### Visual

| Id | Decision | Alternatives | Reasoning |
|---|---|---|---|
| DD-V1 | Evolve the PF-1 palette to **warm paper neutrals + scholar blue `#24459C` + ochre accent** (`DESIGN.md` §2) | Keep indigo `#4338ca`; teal primary | Indigo/violet reads as generic SaaS (explicitly to avoid); warm paper reduces glare over long sessions; all pairs meet AA (computed). **Changes an implemented PF-1 token set → needs owner sign-off (DD-O12)** |
| DD-V2 | **IBM Plex Sans** (UI) + **Source Serif 4** (reading) + **STIX Two Math** (MathML), self-hosted via `next/font` | System stack (current, 0 bytes); Inter; one family only | Distinct academic identity; Plex has a Devanagari companion for a future Hindi edition; no runtime third-party request. Adds font bytes → owner sign-off (DD-O12); system stack is the fallback |
| DD-V3 | **Light theme default**; dark theme optional, following OS setting, user-overridable | Dark default; no dark mode | NN/g research: light polarity performs better for most readers; dark helps some low-vision users and night use |
| DD-V4 | Exam palette follows **NTA/IIT functional semantics** with EIE's own shapes, text labels and colours | EIE-invented states | Exam-day transfer; WCAG 1.4.1 requires non-colour cues |
| DD-V5 | **One level of cards**; lists as rows; different layouts per task (reader, runner, exam, analysis) | Card-grid dashboard everywhere | Brief explicitly rejects card overload and repeated layouts |

### Technical (frontend-facing)

| Id | Decision | Alternatives | Reasoning |
|---|---|---|---|
| DD-R1 | Author maths as a **validated LaTeX subset** in existing text columns; render to **MathML in Server Components** with an in-process cache keyed by content hash (`DESIGN.md` §7) | Client-side KaTeX/MathJax; images of equations; stored rendered column (migration) | Accessible, no client JS, no migration, render once per process. Needs a converter dependency (Temml preferred) → ADR + owner (DD-O13) |
| DD-R2 | **No chart library**; small SVG components for line/bar/strip charts | Recharts, Chart.js | Few chart types needed; zero dependency; full accessibility control |
| DD-R3 | **No third-party scripts** on student pages (no analytics SDK, no ad SDK, no chat widget) | Product analytics SDK | Privacy of minors (DPDP), performance, CLAUDE.md dependency rule. First-party server logs suffice for now |
| DD-R4 | **Resilient attempts, not a full offline app**: local draft persistence + ordered replay with `clientSeq` | Service worker PWA with offline content | Covers the real risk (losing answers on 4G drops) at low cost; PWA adds cache-invalidation and integrity complexity |
| DD-R5 | Search deferred; when built, Postgres full-text search | pgvector semantic search | Small catalogue; ADR-028 embeddings deferred |
| DD-R6 | Current study context = existing `student_track_enrollments.is_primary` | New profile column; cookie | Already exists, cross-device, no migration |
| DD-R7 | Weekly target days stored **on the device** until the Stage 7 preferences migration; weekly days computed from existing response events | Migration in Stage 4 | Avoids a migration before it is needed |

## 2. Deviations from existing documents (flagged, not silently applied)

| Existing statement | Where | Proposal here | Status |
|---|---|---|---|
| "streak of study days", "progress ring per subject" on Home | `PLATFORM_ARCHITECTURE.md` §2.3 | Weekly rhythm (DD-P1); coverage bars with numbers (rings hide n) | RECOMMENDED; architecture doc is itself a proposal |
| System font stack, "no web-font download" | `PLATFORM_ARCHITECTURE.md` §2.4, `globals.css` | Self-hosted fonts (DD-V2) | OWNER DECISION DD-O12 |
| Deep indigo primary `#4338ca` | PF-1 tokens | Scholar blue `#24459C` + paper neutrals | OWNER DECISION DD-O12 |
| Bottom tab bar on mobile for students | `PLATFORM_ARCHITECTURE.md` §2.4 | Same (not yet built; `MobileMenu` exists) | Consistent |
| Student nav: Home, Syllabus, Practice, Progress, Mock exams | `src/app/student-nav.ts` | Home, Learn, Practice, Tests, Progress (+ Revise, History) | RECOMMENDED |
| Classes 9–12 + dropper in `public.classes` | migration `20261202100000` | Add the class 8 row only when the owner activates CBSE 8–10 | Deferred; no migration now |

No proposal here changes an owner-approved policy: ads rules, evidence
thresholds, track separation, closed registration, KL licence, G-2,
ADR-032 and ADR-033 conditions are preserved.

## 3. Decisions requiring owner approval

Only **PF-7 resumption**, **DD-O12** and **DD-O13** affect Stages 1–8
(see `FINAL_IMPLEMENTATION_PLAN.md` §7). All others gate later
capabilities and need no answer before implementation starts.

| Id | Question | Recommendation | Blocks |
|---|---|---|---|
| DD-O1 | When may real students register (registration flag, invite path)? | Keep closed; open invite-only after the security review items and DD-O3 are done | All real-user features |
| DD-O2 | Provide the Google Cloud OAuth client | Provide when real users are near; hide the button until then | Google sign-in |
| DD-O3 | Minors: age gate, verifiable guardian consent (DPDP), when and how date of birth is collected | Ask DOB at sign-up; guardian consent before any data processing for under-18s; legal review | Real students; settings privacy |
| DD-O4 | Which contexts to activate first, and in what order | Start with one entrance track + its matching CBSE class only when reviewed questions exist | Every student surface for real users |
| DD-O5 | Exact ad slots within approved areas: is the chapter Overview "curriculum browsing"? Any slot on results pages? | Slots only on Home (below fold) and Learn hub/subject lists; none on chapter pages, results or review | Ads module design |
| DD-O6 | Monetisation model (free with ads / subscription / free) and ads for minors | Decide before building ads; under DPDP, no behavioural tracking or targeted ads to children — contextual only, or none for under-18s | Ads, pricing pages |
| DD-O7 | May evidence from a chapter mapped to two tracks count in both? (The four-context limit is settled by the schema, DD-P13) | **No** sharing by default | Later analytics only; not a Stage 1–8 blocker |
| DD-O8 | Confirm exam patterns (JEE Main, JEE Advanced, NEET, CBSE) for mocks | Confirm from the registered official bulletins into ADR-033 configurations | Full-length mocks, test instructions |
| DD-O9 | Accessibility accommodations (extra time, scribe-like modes) | Policy: student-requested extra time in practice tests only, never on "official pattern" mocks unless owner approves | Timer options |
| DD-O10 | Notification channels (email, push, WhatsApp/SMS) | In-app only for now; email when a provider is approved; no SMS/WhatsApp (cost, consent) | Reminders |
| DD-O11 | Who authors notes, worked examples and formula sheets; KL licence wording | Owner-authored/commissioned content through the two-approval pipeline; KL licence decision first | Learn content (S-09, S-10) |
| DD-O12 | Accept the visual identity (palette DD-V1, fonts DD-V2) | Accept; fallback = keep PF-1 palette + system fonts | Design system implementation |
| DD-O13 | Maths rendering dependency and authoring format (ADR) | Temml (MathML-only) or KaTeX MathML output, server-side; record ADR | Any real maths content |
| DD-O14 | CBSE board practice: objective sections only, or subjective self-assessment against marking schemes? | Objective + case-based MCQs first; subjective later with reviewed marking schemes | CBSE test experience |
| DD-O15 | Usability research with students (contacting people, minors, consent) | 5–8 sessions on prototypes with guardian consent; ₹0 volunteers | Validating this design |
| DD-O16 | Data retention and deletion for student attempts | Define in the security review follow-up | Privacy settings |

## 4. Existing open items this design depends on (already in the register)

| Item | Source | Effect on student UI |
|---|---|---|
| Subject minimum (40 items, 4 sessions) and preliminary minimum (5) | PROPOSED, `weakness.ts`; open before Phase 9 | Subject-level labels and the preliminary accuracy display wait for owner approval; design uses chapter threshold only |
| Answers made before deadline but delivered after deadline + grace | OPEN Phase 8 item (2026-11-29) | Offline queue behaviour at the deadline |
| `study_sessions` exact schema | PROPOSED | Weekly rhythm and "sessions" counts |
| ADR-032 / verification architecture | Proposed | No "verified" label anywhere for students |
| G-2 (hosted AI on owned content) | Pending | No tutor, no AI explanations |
| KL licence | Pending | No KL-derived notes or formulas |
| Syllabus confirmation (CBSE 2026-27, JEE Main 2027, NEET 2026); JEE Advanced map | Pending | "Draft" label on all syllabus surfaces; no JEE Advanced Learn |
| ADR-033 condition 7 | Accepted with conditions | No context is shown to ordinary accounts until the owner activates a track |

## 5. Unresolved (OPEN, no recommendation yet)

- Whether to show **time-per-question benchmarks** (needs real cohort
  data; otherwise only the student's own times).
- Whether **Hindi** is in scope for the student UI (the owner's 0.5-B
  "English only" decision covers benchmark content; UI language is not
  decided).
- Whether **parents** get a read-only view (consent and privacy design
  needed).
- **Spaced revision scheduling** rules for the mistakes notebook (needs
  data; start with simple "revisit after 3 and 7 days" reminders in-app).
