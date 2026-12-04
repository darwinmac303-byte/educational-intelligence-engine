# EIE end-to-end integration architecture (internal)

**Status: design document only (2026-12-04). Nothing here is built by this
document, and no new exam track is implemented.** It shows how the parts
that exist connect into one internal system, what each connection waits
for, and which owner decisions gate which step. Implementation starts only
when the owner approves it, and parts that depend on pending decisions
(ADR-032, the Knowledge Layer licence, the EIE-01 conventions, G-2, the
exam-configuration ADR) wait for those decisions.

Engineering progress here is not evidence of educational capability. A
capability is usable for students only when its release gate is met on a
human-reviewed set (`docs/PHASE1_APPROVAL.md` §2); none is met today.

## 1. Principles

1. **One shared engine, separate exam configurations.** Understanding,
   concept identification, complexity, solving, verification and
   explanation are track-neutral. Everything that differs by exam lives in
   versioned exam-configuration records (§4). Tracks never share a
   pattern, difficulty or marking scheme by assumption; shared content is
   linked through explicit mapping tables (CLAUDE.md §5.4).
2. **One contract.** Engines exchange the Question Representation
   (`src/server/engine/qr/types.ts`). Each engine adds only its own part
   and a trace entry; none overwrites another's (exists, ADR-030).
3. **Suggestions until gated.** Every engine output is a suggestion for a
   person until its capability's gate is met. A per-capability, per-track
   release flag decides whether students can see it, and it is off.
4. **Students are graded by reviewed keys, not by the engine.** Practice
   and exams grade against human-reviewed answer keys (exists). The engine
   never grades a student until EIE-03 and EIE-04 gates are met and the
   owner switches the flag.
5. **Honest labels everywhere.** Verified, unverified, abstained, draft
   and preliminary are shown as such to anyone who sees engine output.
6. **No model.** Nothing in this design calls a hosted or external model
   while G-2 is pending. Every engine part described here is
   deterministic code.

## 2. The parts and how they connect

```
                     ┌──────────────────────── Knowledge Layer ─────────────────────────┐
                     │ concepts, prerequisite graph, formulas, constants, elements,      │
                     │ fact cards, misconceptions, solution bank, per-track mappings     │
                     └───────────────▲───────────────────────────────▲──────────────────┘
                                     │ reads (approved entries for release)
 question ──► EIE-01 understand ──► EIE-02 concepts ──► EIE-03 solve ──► EIE-04 verify ──► EIE-05 explain
              (format, quantities,  (track, chapter,    (solution        (verdict)          (from verified
               target)               concepts)           graph)                              graph only)
                                                            │
                                                            ▼
                                                      EIE-06 complexity profile
                     │                                                       │
                     ▼                                                       ▼
            exam configuration (per track) ──────────────► Question Representation (QR)
                                                                     │
          ┌──────────────────────────────┬───────────────────────────┼──────────────────────────────┐
          ▼                              ▼                           ▼                              ▼
  content pipeline              student practice             learning analytics             evaluation
  (authoring, human review,     (attempts, grading by        (evidence per concept,         (frozen sets,
   publication)                  reviewed keys, review)       ability, weaknesses)           single runs, gates)
                                         │                           │
                                         └──────────► adaptive learning foundations ◄────────┘
                                                      (data contracts only; no policy)
```

| Part | Where | Status |
|---|---|---|
| Knowledge Layer | `knowledge/*.yaml`, `src/server/knowledge/`, database mirror | Implemented and tested; 0 of 115 entries approved |
| EIE-01 understanding | `src/server/engine/understand/` (`eie-01/4`) | Implemented and tested; gate not met; conventions pending (`docs/decisions/EIE-01_CONVENTIONS.md`) |
| EIE-02 concept identification | `src/server/engine/question-classifier.ts` (v3), `integrate/classify-solved.ts` (v4) | Implemented and tested; suggestion-only (enforced); gate not met |
| EIE-06 complexity | `src/server/engine/complexity/` (`eie-06/2`) | Implemented and tested; gate not measured |
| EIE-03 solving | `src/server/engine/solver/` (`eie-03/7`) | Implemented and tested; gate not met |
| EIE-04 verification | `src/server/engine/verifier/` (`eie-04/10`) | Implemented and tested; gate not met; ADR-032 pending (`docs/decisions/VERIFICATION_ARCHITECTURE.md`) |
| EIE-05 explanation | `src/server/engine/explain/` (`eie-05/1`) | Implemented and tested; no human ratings |
| Evaluation | `scripts/evaluate-*.ts`, `eval/` (EIE-Bench), `src/server/review/` (review store) | Implemented; no human-reviewed set exists yet |
| Student practice | `src/server/exams/`, `/practice`, `/attempts/[id]` | Implemented and tested locally (M5); not deployed |
| Learning analytics | `src/server/analytics/`, `src/server/engine/weakness.ts` | Implemented and tested locally (M6); several thresholds provisional |
| Adaptive learning foundations | — | Not built; contracts proposed in §6.4 |

Today the parts are connected only in tests and evaluation scripts. The
platform calls the engine in two places: question placement suggestions
(`src/server/questions/placement.ts`) and weakness analysis
(`src/server/analytics/analytics-service.ts`).

## 3. The engine service (proposed)

One internal entry point in `src/server/engine/`:

```
analyseQuestion(question, examConfig, options) → QR
```

- **Stages** run in order: understand, identify concepts, solve, verify,
  explain, profile complexity. Each stage adds its part and a trace entry.
  A stage that abstains stops the stages that need it (no solution → no
  verification, explanation or profile) and records why.
- **Versions.** The QR records every engine version, the Knowledge Layer
  version and the exam-configuration version. An output is reproducible
  from those.
- **Caching.** Results are cached by (question content hash, engine
  versions, Knowledge Layer version, configuration version), so unchanged
  content is never reprocessed (CLAUDE.md §5.11).
- **Release flags.** Per capability and per track, stored with the exam
  configuration, default off. A flag can be switched on only when the
  capability's gate is met for that track on a human-reviewed set and the
  owner approves; the service refuses to expose output whose flag is off
  to a student-facing caller.
- **Callers.** Only service-layer modules call it (content pipeline,
  internal reviewer view, evaluation). Routes and components never call
  engines directly.
- **Limits.** Input length bounds (EIE-01 already refuses stems over 8,000
  characters), per-stage time limits, and abstention instead of partial
  results on timeout. No network access.

## 4. Exam configuration (proposed; needs its own ADR first)

A versioned record per exam track. Changing a track means a new version of
that track's record, never an edit of another track's.

| Field | Example | Used by |
|---|---|---|
| Track id and display name | `JEE_MAIN` | All |
| Syllabus version | JEE (Main) 2027, draft | EIE-02, curriculum |
| Chapter and concept mapping | per-track concept cards and mapping tables | EIE-02, analytics |
| Question formats allowed | MCQ single, numerical value | EIE-01 checks, practice UI |
| Answer rules | integer or two decimals, rounding rule | EIE-04 tolerance (§4 of the verification document), grading |
| Marking scheme | +4 / −1 / 0, cited bulletin | Practice and exams |
| Stated-value conventions | none until a reviewer confirms one | Solver, verifier |
| Difficulty calibration | placeholder until response data exist | EIE-06, adaptive |
| Release flags | all off | Engine service |
| Ads policy flags | dashboard and curriculum browsing only | Ads module |

Current tracks: CBSE, JEE Main and NEET have draft syllabus maps; JEE
Advanced has none until its documents are supplied. Future exams (CBSE 8 to
10, IIT Foundation, NIFT, Olympiads) would each be a new record, added only
when the owner schedules them. None is implemented in this stage.

## 5. Shared versus per-track

| Shared (one copy) | Per track (configuration) |
|---|---|
| The engines and their code | Syllabus versions, chapters taught |
| Knowledge Layer entries (formulas, constants, facts) | Which entries a track uses (explicit mapping) |
| The QR contract and invariants | Formats, answer rules, marking |
| Verification methods | Release flags and gates met |
| The review infrastructure | Difficulty calibration |
| Analytics algorithms | Analytics thresholds where a track needs its own |

## 6. Flows

### 6.1 Content authoring

```
draft question ─► engine analysis (suggestions) ─► automatic checks ─► two human reviews ─► publication
```

Engine output (format, quantities, placement, solution, verdict,
explanation, complexity) is shown to the reviewer as labelled suggestions.
The reviewer confirms or corrects; corrections are kept as evaluation data.
Publication follows `docs/CONTENT_PIPELINE.md` unchanged.

### 6.2 Student practice

```
student ─► practice or exam attempt ─► server-side grading against the reviewed key ─► review screen
                                              │
                                              ▼
                                   first-attempt evidence ─► analytics
```

This exists today (M5). Integration adds, behind flags that stay off:
showing a release-verified explanation after an attempt. The engine does
not grade students.

### 6.3 Learning analytics

Evidence comes from attempts on published questions, through reviewed
question–concept links. Ability per concept and weakness lists follow the
M6 framework (`docs/AI_ARCHITECTURE.md` §8): confirmed and preliminary
results stay separate, and recommendations use confirmed results only.
Engine-suggested concept links never feed analytics until confirmed by a
reviewer.

### 6.4 Adaptive learning foundations (contracts only)

Adaptive selection is **not** designed into behaviour here. What is
defined is the data it would need, so that the parts above record it from
the start:

| Contract | Contents | Source |
|---|---|---|
| Item record | Concepts (reviewed), track, format, complexity profile, calibrated difficulty when it exists | Content pipeline, EIE-02, EIE-06, response data |
| Learner state | Per concept: evidence count, ability estimate with interval, last seen, confirmed or preliminary | Analytics |
| Prerequisites | Concept graph edges, per track | Knowledge Layer |
| Event log | Attempt events with item version and timing | Exams |

Any selection policy needs, at least: the EIE-06 gate met, difficulty
calibrated from real responses, an evaluation design, and the owner's
decision. Until then the platform offers student-chosen practice only.

### 6.5 Evaluation and benchmarking

```
set authored (not by the engine's author) ─► two blind reviews ─► adjudication ─► freeze (owner signs)
      ─► single run of the frozen engine ─► aggregate result against the gate ─► owner decision on the flag
```

The review store (`docs/reviewers/INFRASTRUCTURE.md`) covers the human
part; the evaluation scripts cover the run. Development sets run in CI as
regression checks and never count as evidence.

## 7. Gates and what they unlock

| Capability | Gate (provisional) | Unlocks, per track | Status |
|---|---|---|---|
| EIE-01 | Format ≥ 98 %, quantity F1 ≥ 95 % | Parse used without human confirmation | Not met |
| EIE-02 | Subject ≥ 95 %, chapter ≥ 85 %, … | Automatic placement | Not met |
| EIE-03 | Wrong among answered ≤ 1 % | Engine solution shown to students | Not met |
| EIE-04 | Catch ≥ 99 %, false alarms ≤ 2 % | "Verified" shown to students | Not met |
| EIE-05 | Faithfulness 100 %, acceptance ≥ 90 % | Explanation presented as authoritative | Not met |
| EIE-06 | Spearman ≥ 0.6 | Difficulty labels, adaptive selection | Not measured |
| End to end | Unverified shown as correct = 0 | Any student-facing engine output | Not applicable yet |

## 8. Decisions this design depends on

| Decision | Affects |
|---|---|
| ADR-032 and the verification architecture | What "release verified" means (§3 flags) |
| Knowledge Layer licence | Which entries may be used outside development |
| EIE-01 conventions | The EIE-01 gate and the next blind set |
| G-2 | Any model in any flow (none in this design) |
| ADR-029 | Calculus coverage only |
| Exam-configuration ADR (to be written) | §4 |
| Reviewer appointments | Every gate |

## 9. Proposed build order, when approved

1. The engine service (§3) with all flags off, internal callers only, and
   latency and failure measurements on development sets.
2. An internal reviewer view that shows engine output with honest labels.
3. The exam-configuration ADR, then migration of the current tracks
   without behaviour change.
4. Engine suggestions in the content pipeline (§6.1).

Not proposed: any student-facing engine output, adaptive selection, new
tracks, models or deployment.

## 10. Risks

- **Integration hides weak parts.** A pipeline that looks complete invites
  the conclusion that it works. Mitigation: flags off, labels on, gates
  per capability.
- **Error compounding.** A reading error in EIE-01 flows into every later
  stage, and EIE-04 cannot catch a consistently computed misreading.
  Mitigation: abstention on ambiguity, end-to-end human-reviewed
  evaluation.
- **Track leakage.** A shared engine could carry one track's conventions
  into another. Mitigation: all conventions in per-track configuration,
  tests that the same question under two configurations differs only
  where the configurations differ.
- **Draft content reaching students.** Mitigation: effective uses gated on
  approved status (pending the licence decision), release flags, and the
  database refusing display of agent-drafted entries (exists).
