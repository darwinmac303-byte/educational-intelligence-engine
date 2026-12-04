# Phase 1 closure and next-stage proposal

Date: 2026-12-04. Prepared by Claude (engineering) for the owner, darwin
reddy, in answer to the owner's Phase 1 closure instruction of 2026-12-04.

**Engineering completion is not educational validation.** All eight Phase 1
milestones are implemented and tested on development data written by the
same engineering agent. **No release gate is met.** No number in this
document is release-gate evidence, and nothing here accepts an ADR or a
licence on the owner's behalf.

Contents:

- Part A: Phase 1 closure report (milestones, capabilities, test results,
  Knowledge Layer coverage, evaluation results, unmet gates, risks).
- Part B: Decisions for the owner (ADR-029, Knowledge Layer licence, EIE-01
  conventions, G-2, ADR-032).
- Part C: Human evaluation infrastructure (summary; the full kit is in
  `docs/reviewers/`).
- Part D: Next-stage proposal.
- Part E: What happens next without any decision.

---

# Part A — Phase 1 closure report

## A.1 Milestones

| Milestone | PR, merge commit | What was built | Status |
|---|---|---|---|
| P1-M1 Contracts and Knowledge Layer | #17, `a1aae85` | Question Representation (QR) and SolutionGraph contracts with invariants and run trace; Knowledge Layer schemas, loader, checker, generated seed and migration with RLS; review records bound to entry version and content hash; owner-controlled reviewer list | Implemented, tested |
| P1-M2 EIE-01 understanding | #18 `e85110b`, #19 `91b1d6d` | Deterministic parser for question format, quantities and target (`eie-01/4`); annotation convention; 120-item dev set; two independent blind sets run once each | Implemented, tested; blind results below gate |
| P1-M3 EIE-03 solver | #20, `a6c856b` | In-house symbolic engine (`eie-cas/3`); plan-search solver over the formula library; 215-problem ADR-029 comparison | Implemented, tested; held-out below gate |
| P1-M4 EIE-04 verifier | #21, `bae322a` | Independent verifier (`eie-04/9`, own evaluator, six checks, closed-vocabulary scope); 17-kind mutation harness; review probes | Implemented, tested; held-out false alarms 2.1 % vs ≤ 2 % gate |
| P1-M5 EIE-05 explanations | #22, `a6cb219` | Template composer from verified graphs (`eie-05/1`, no model); separate faithfulness checker (`eie-05-faith/2`) | Implemented, tested; no human ratings |
| P1-M6 EIE-06 complexity | #23, `d1f4ee8` | Complexity profile (`eie-06/2`); expert-ranking evaluation (Bradley–Terry, Spearman, bootstrap) with planned pairs | Implemented, tested; gate not measured |
| P1-M7 EIE-02 integration | #24, `7698a28` | Classifier `eie-02/4`: evidence from verified solutions, topic tags, prerequisites. Embeddings not proposed (ADR-028 stays deferred) | Implemented, tested; blind v4 blocked |
| P1-M8 Coverage and checkpoint | #25, `9e9189d` | 19 new draft formulas (35 total), 12 new draft fact cards (17 total); solver `eie-03/7`; verifier `eie-04/10` with ADR-032 | Implemented, tested; coverage partial |

Each milestone has its own report in `docs/phase1/P1-M*_REPORT.md`. Every
milestone PR went through several rounds of independent agent review before
merge (the most: P1-M3, P1-M6 and P1-M8, each about nine or ten rounds).
Those reviews are engineering checks, not human validation.

## A.2 Implemented capabilities

What the engine can do today, on development data, with no model and at ₹0:

- **Understand** a question in text: format (MCQ single/multi, numerical,
  integer, assertion-reason, descriptive), quantities with units and
  symbols, and the target quantity.
- **Place** a question in a track, subject and chapter, as a suggestion
  only (`CLASSIFIER_RELEASE_GATE.met = false` in code).
- **Solve** single-chain numerical questions over 35 formulas (physics,
  chemistry, mathematics) by plan search, or **abstain**.
- **Verify** a solution independently: recompute, units and dimensions,
  provenance of givens, target match, validity, and scope. It returns
  verified, unverified or refuted. Formulas added in P1-M8 are never
  verified until cleared (ADR-032).
- **Explain** a verified solution with templates, and check that the
  explanation says only what the graph says.
- **Profile** complexity (steps, formulas, concepts, algebraic depth, unit
  conversions).
- **Knowledge Layer**: 115 entries (35 formulas, 17 constants, 35 elements,
  17 biology fact cards, 4 misconceptions, 7 sub-concepts) plus 12 concept
  edges, each with provenance, version, status and permitted uses. All are
  drafts. None can be shown to students.

What the platform side has (from the 2026-12-02 foundation, unchanged in
Phase 1): sign-in, curriculum browsing per track, practice and timed
attempts with server-side grading, analytics with evidence thresholds, and
RLS on every table. The platform uses the earlier engine utilities
(expression and unit parsing to normalise practice answers in
`src/server/exams/normalize.ts`; weakness analysis for the dashboard in
`src/server/analytics/analytics-service.ts`). The **Phase 1 engines**
(EIE-01 and EIE-03 to EIE-06) are not connected to student practice; of
the Phase 1 work, only classification is exposed, through
`/api/v1/engine/classify`, to signed-in users.

## A.3 Actual test results

Run on `main` at `9e9189d`, 2026-12-04:

| Check | Result |
|---|---|
| Unit tests (`npx vitest run`) | 438 passed, 28 skipped (the skipped tests are integration tests that need the local database) |
| `npm run check:quick` on the P1-M8 head | All checks passed (guardrails, guardrail and hook tests, config, data validation, question and knowledge seeds, typecheck, lint, format, unit tests) |
| pgTAP (`npx supabase test db`, local database, P1-M8) | 197 of 197 passed |
| CI on the P1-M8 final commit `9dfb691` | Green |
| `npm run check:full` | **Not run** for this closure |
| Integration tests (local database) | Last full run recorded in Phase 1: 307 of 307 in P1-M2 (`docs/phase1/P1-M2_REPORT.md`). Not re-run since |
| E2E (Playwright) | Last run recorded: 26 in the 2026-12-02 stabilisation. No E2E run is recorded during Phase 1 |

## A.4 Knowledge Layer coverage

All 115 entries are `draft`, authored by `agent:claude`, with no human
review. `npm run data:validate` reports 0 entries displayable under an
active licence.

Chapters with at least one formula or fact card (from each entry's
`taughtIn`):

| Track | Subject | Chapters in syllabus | Chapters covered |
|---|---|---|---|
| CBSE | Physics | 28 | 11 |
| CBSE | Chemistry | 19 | 4 |
| CBSE | Mathematics | 26 | 3 |
| CBSE | Biology | 32 | 14 |
| JEE Main | Physics | 20 | 9 |
| JEE Main | Chemistry | 20 | 4 |
| JEE Main | Mathematics | 14 | 3 |
| NEET (UG) | Physics | 20 | 9 |
| NEET (UG) | Chemistry | 20 | 4 |
| NEET (UG) | Biology | 10 | 7 |
| JEE Advanced | all | not mapped | 0 (official documents not supplied) |

Gaps by kind: most chemistry and mathematics chapters need knowledge a
single-formula library cannot hold (reactions, mechanisms, proofs,
calculus, coordinate geometry). The solution bank is empty because no graph
has been human-reviewed. Misconceptions (4) and sub-concepts (7) are pilot
sizes. The syllabi themselves are drafts the owner has not confirmed.

## A.5 Evaluation results and limitations

Development data unless stated. "Same author" means the set and the engine
were written by the same agent, which inflates results.

| Engine | Measured result | Kind of set | Gate | Met? |
|---|---|---|---|---|
| EIE-01 | Blind v1 on `eie-01/1`: format 92.5 %, quantity F1 94.4 %. Blind v2 on `eie-01/3`: format 99.4 %, quantity F1 90.9 % | Independent-agent blind sets, each run once | Format ≥ 98 %, quantity F1 ≥ 95 % | No; not human-reviewed |
| EIE-01 | Format 1.00, quantity F1 0.997 (`eie-01/4`) | Dev, same author | — | Indicator only |
| EIE-02 | v4 chapter top-1 up on the numerical dev set in all three tracks | Dev, same author | Subject ≥ 95 %, chapter ≥ 85 %, … | Not measured (blind v4 blocked) |
| EIE-03 | Solver held-out v2 on `eie-03/2`: of 44 answerable, 25 agree, 2 disagree, 17 abstained; plus 1 answer where the key expects abstention (3 of 28 answers wrong) | Agent held-out, run once | Wrong among answered ≤ 1 % | No |
| EIE-03 | `eie-03/4` on verifier held-out v2: 48 of 69 agree, 0 wrong | Agent held-out, run once | — | Indicator only |
| EIE-03 | Dev v1 30/33, dev v2 20/24 agree, 0 disagree with a key; 1 answer where abstention was expected (e28, a wrong value) (`eie-03/7`) | Dev, same author | — | Indicator only |
| EIE-04 | 1 of 48 correct graphs refuted (2.1 %), 755 of 755 mutants caught (on `eie-04/2`) | Agent held-out v2, run once | Catch ≥ 99 %, false alarms ≤ 2 % | No (false alarms) |
| EIE-04 | 69 of 95 correct graphs verified, 0 refuted; 0 of 1185 planted errors verified (`eie-04/10`) | Dev, same author | — | Indicator only |
| EIE-05 | 69 of 69 faithful; 2588 of 2588 planted unfaithful edits caught | Dev, same author | Faithfulness 100 %, reviewer acceptance ≥ 90 % | No (no human ratings) |
| EIE-06 | 96 items profiled | Dev | Spearman ≥ 0.6 with expert order | Not measured (no judgements) |
| End to end | No unverified answer is shown as correct (nothing is shown to students) | — | Unverified shown as correct = 0 | Not applicable yet: no student-facing path exists |

Limitations that matter more than the numbers:

1. **"Verified" is not evidence of a correct reading.** Across P1-M4 and
   P1-M8, each fresh independent review found new natural wordings where a
   wrong answer was verified (11, 42, 25, 24, then seven rounds in P1-M8).
   Each round was fixed, and each next round found more. EIE-04 is an
   engineering component, not a safety net, until a human-reviewed held-out
   evaluation measures it.
2. **The newest versions are not held-out measured.** Every held-out or
   blind set has been spent on an earlier version. The current `eie-01/4`,
   `eie-03/7` and `eie-04/10` have only development numbers.
3. **The solver answers wrongly in places where it used to abstain**
   (P1-M8 known gaps: a braking force read as a centripetal force, standard
   g used while the stated radius and mass go unused, work at an angle
   ignoring the angle). None of these are verified.
4. **Coverage is narrow**: single-chain numerical questions. Multi-step,
   multi-concept, proof, descriptive, organic chemistry and diagram
   questions abstain.
5. **Agent-written sets**: every key in every set is agent-written.

## A.6 Unmet release gates

| Gate (provisional, `PHASE1_APPROVAL.md` §2) | Status | What is blocked | What meeting it needs |
|---|---|---|---|
| EIE-01 format ≥ 98 %, quantity F1 ≥ 95 % | Not met | Using a parse without human confirmation | Convention rulings (Part B.3); human-reviewed blind set |
| EIE-02 placement thresholds | Not met | Any automatic placement (enforced in code) | Human-reviewed blind set v4 |
| EIE-03 wrong among answered ≤ 1 % | Not met | Showing an engine-solved answer to students | Human-reviewed held-out set with at least 299 answered items and no wrong answer (more if errors occur, or if the gate is read per track); at the measured answer rate that is roughly 600 items (Part C) |
| EIE-04 catch ≥ 99 %, false alarms ≤ 2 % | Not met | Any "verified" claim shown to students | Human-reviewed held-out set; ADR-032 decision |
| EIE-05 faithfulness 100 %, acceptance ≥ 90 % | Faithfulness measured on dev only; acceptance not measured | Presenting an explanation as authoritative | Human ratings |
| EIE-06 Spearman ≥ 0.6 | Not measured | Difficulty labels, adaptive selection | Expert pairwise judgements |
| End to end: unverified shown as correct = 0 | Not applicable yet | Any student-facing release | All of the above, plus an end-to-end run |
| Knowledge entries approved | 0 of 115 | Showing any entry to students | Two independent reviewers per entry version; the licence decision (Part B.2) for the 63 EIE-drafted entries; a rights decision for the 52 constants and atomic weights (CODATA, IUPAC sources with no licence recorded) |

## A.7 Remaining risks

**Security**

- Not implemented yet (policy only): rate limiting, nonce-based CSP, MFA
  for staff, exam anomaly signals, DPDP consent and export/delete flows,
  audit of service-role writes (`SECURITY.md` §11).
- Branch protection is unavailable on the free private plan. Merges are
  guarded by `scripts/dev/merge-pr.mjs`, hooks and CI, which are mechanical
  checks, not a security boundary.
- The Knowledge Layer's effective uses are computed when the seed is
  built; a licence change needs a reseed. Licences with start or expiry
  dates are refused until validity is checked at read time.
- Residual content-rights risks: a content admin can register a file under
  the wrong source at upload, or paraphrase stored text. Both rely on human
  review in the content pipeline.

**Licensing**

- No Knowledge Layer entry has an effective use. For the 63 EIE-drafted
  entries the cause is the draft `eie-engineering-knowledge` licence; the
  owner's stated approval differs from it in several ways (Part B.2). The
  17 constants and 35 atomic weights cite `codata-2018` and
  `iupac-standard-atomic-weights`, which have no licence recorded, so B.2
  does not cover them.
- CBSE, NTA and JEE Advanced papers: legal review (CA-2) not done; no
  official paper is used.
- Constants and atomic weights cite CODATA and IUPAC. The rights decision on
  recording those sources formally is pending (planning records only).

**Architecture**

- The engine is not connected to the student practice path. Until it is,
  end-to-end behaviour (latency, failure handling, honest labels) is
  untested.
- The per-review rule approach in EIE-04 did not converge. ADR-032 contains
  it for new formulas, but older formulas carry the same kind of risk.
  Only human-reviewed evaluation can bound it.
- Tracks are rows in the database `tracks` table, but the engine contracts
  hard-code the four codes (`QR_TRACKS` in `src/server/engine/qr/types.ts`),
  and syllabus versions, marking schemes and formats are spread across
  modules. Adding CBSE 8–10, NIFT, IIT Foundation or Olympiads needs a
  track-configuration model first (Part D).
- Solver coverage grows only with reviewed knowledge. Authoring volume and
  reviewer time, not code, are the bottleneck.
- Nondeterminism risk if nerdamer-prime is adopted: it returned different
  output for repeated identical calls in one process (ADR-029 evidence).

---

# Part B — Decisions for the owner

None of these is accepted. Each is presented once; the recommended option
is marked. "Blocks development" means engineering cannot proceed sensibly
without it; "blocks release" means it only stops something reaching
students.

## B.1 ADR-029 — Symbolic algebra

**Decision required.** Whether EIE adopts an external symbolic-algebra
library, and if so, under which conditions.

**Current state.** In-house engine `eie-cas/3` is built and in use. The
215-problem comparison (P1-M3, agent-written problems, every answer
checked numerically with mathjs, independently of both engines):

| Option | Correct | Wrong | Abstained |
|---|---|---|---|
| In-house | 188 | 0 | 27 |
| nerdamer-prime 1.5.0 alone | 195 | 7 (6 wrong, 1 wrongly equal) | 14 |
| nerdamer-prime behind EIE's checks | 190 | 0 | 25 |
| In-house first, then gated nerdamer-prime | 210 | 0 | 5 |

The in-house gap is indefinite integration (15 of 40 problems).

**Recommendation.** Keep the conditional approach the owner set: in-house
stays the default. Do **not** adopt nerdamer-prime now. Revisit only when
calculus questions are in scope for the solver, and then adopt it only as
a fallback whose every answer must pass EIE's own checks, starting with
indefinite integration, pinned to an exact version, with a fresh instance
per call. Before that, re-run the comparison on a human-reviewed set,
because the 215 problems were written by the same agent.

**Alternatives.**

1. Adopt nerdamer-prime now as a gated fallback (+22 problems solved on
   this set, 0 wrong after gating).
2. In-house only, permanently (indefinite integration and general symbolic
   solving keep abstaining, or are built in-house at a high cost).
3. compute-engine instead (broadest calculus; 31 MB; pre-1.0 and changing
   often).

**Technical consequences.** Recommended: no new dependency, no supply-chain
surface, deterministic output. Adoption: about 3 MB runtime dependency,
licence line, pinned version, regression suite in CI, and an adapter that
works around its repeated-call nondeterminism.

**Educational and safety consequences.** Recommended: calculus items that
need indefinite integration abstain, which is honest but leaves a gap.
Adoption: more coverage, and the safety rests on EIE's checks catching
every wrong library answer; on this set they did, on an agent-written set.

**Blocks.** Neither development nor release now. It blocks only
calculus coverage beyond derivatives, which is not in the next stage.

## B.2 Knowledge Layer licence

**Decision required.** Activate a licence for EIE-authored Knowledge Layer
entries, with the uses and conditions in the owner's instruction of
2026-12-04: "EIE-authored content to be used for display, original question
generation, explanations, internal computation and verification after two
independent reviewers approve the exact content version." The owner calls
this a previously communicated approval. The repository and the messages
this thread can read hold no earlier record of it, so this document cites
the 2026-12-04 instruction as its source; if an earlier message exists, its
reference should be added.

**Scope.** The licence covers the 63 entries whose source is
`eie-engineering-knowledge` (35 formulas, 17 fact cards, 4 misconceptions,
7 sub-concepts). It does not cover the 17 constants (`codata-2018`) or the
35 atomic weights (`iupac-standard-atomic-weights`): those sources have no
licence recorded, and need their own rights decision before any of those
entries has an effective use.

**Reconciliation with the registry and the code.**

| # | Owner's statement | Registry or code today | Discrepancy |
|---|---|---|---|
| 1 | Approved | Licence `eie-engineering-knowledge-v1` has `status: draft` ("PROPOSED, not active") | Not active, so effective uses are none |
| 2 | Display, original question generation, explanations, internal computation, verification | `permitted_uses: [store, display, derive_questions, ai_retrieval, model_evaluation]` | The registry adds `ai_retrieval` and `model_evaluation`, which the owner did not list. In the use vocabulary, `derive_questions` means "write new questions or explanations based on it" (migration `20261202200000_knowledge_sources.sql`), so explanations map to `derive_questions` (plus `display` to show them). Internal computation and verification have no code of their own; `store` is "keep a private copy and extract it". `ai_retrieval` is defined as retrieval "by the AI tutor or engine", so whether the engine's deterministic lookups count as `ai_retrieval` needs a ruling |
| 3 | Every use only after two independent reviewers approve the exact content version | Three conditions: own words, never copied; shown to students only after two independent human reviews; no AI training or third-party AI processing | The registry gates only display. The owner's wording gates every use |
| 4 | Two **independent reviewers** | `src/server/knowledge/check.ts` and the database count the owner as one of the two accepts, and allow `approved` over a reviewer's objection with one reviewer's accept plus the owner's | The code is looser than "two independent reviewers" if the owner is not meant to count as one |
| 5 | Uses apply after approval | Effective uses are computed as `permittedUses` ∩ licence, with no status check (`check.ts`); 108 draft entries list `display` | Activating the licence as it stands would give drafts `display`, which the database refuses (`knowledge_agent_entries_not_displayed`), so the reseed would fail; `derive_questions` would not be gated by review at all |
| 6 | "EIE-authored" | Entries are `author: agent:claude`; CA-5 covers content the owner wrote; licence `eie-owner-authored-v1` already covers that | Whether "EIE-authored" includes content drafted by Claude for EIE needs to be explicit |

A further point follows from #3: the engine uses draft entries today inside
development and tests (no student sees them). Read strictly, the owner's
wording would make even that use wait for two reviews, which would stop
engine development on every entry until reviewers exist.

**Recommendation.** Record the owner's approval as licence
`eie-engineering-knowledge-v1`, activated, with:

- uses: `store` (internal computation and verification), `display`, and
  `derive_questions` (original questions and explanations);
- `ai_retrieval` and `model_evaluation` removed until the owner grants
  them; the engine's deterministic lookups are treated as `store`, and
  `ai_retrieval` is kept for retrieval by a model;
- condition, **enforced in code**: an entry has effective uses only in a
  version with status `approved`, so the checker and the seed compute
  effective uses as `permittedUses` ∩ licence ∩ (approved only);
- the owner decides whether the owner may count as one of the two
  reviewers. Recommended: no for entries the owner has not written, and
  the code then requires two appointed reviewers' accepts;
- explicit wording: "EIE-authored" includes entries drafted by EIE
  engineering, including Claude, in EIE's own words, with the owner as
  licensor;
- explicit carve-out: draft entries may be used inside the engine for
  development and tests only, never shown to students and never used for
  student-facing output.

The exact registry text is in Part E. It is **not applied**: the owner's
statement differs from the registry and the code, and changing a licence
classification needs the owner's review of the final wording.

**Alternatives.**

1. Apply the owner's wording literally (every use, including development
   use, waits for two reviews): safest, but stops engine work on any entry
   until reviewers exist.
2. Keep the draft licence until reviewers exist: nothing changes now;
   nothing displays either way, because no entry has two reviews.
3. Keep `ai_retrieval` and `model_evaluation` in the licence (self-hosted
   models only while G-2 is pending).

**Technical consequences.** A registry change; a checker and seed change
so effective uses require `approved` status (with tests); if the owner
does not count as a reviewer, a change to the review rules in `check.ts`
and the database constraint (a migration with pgTAP tests); a reseed.

**Educational and safety consequences.** No change in what students see
until reviewers approve entries; the review gate stays the safeguard.
Removing the two model uses keeps the Knowledge Layer out of any model
pipeline until the owner decides.

**Blocks.** Release only. Under the recommended carve-out, development
continues. Under alternative 1, development on unreviewed entries stops.

## B.3 EIE-01 parsing conventions

**Decision required.** Rulings on 14 convention questions the P1-M2 report
lists (`docs/phase1/P1-M2_REPORT.md`, "Convention questions"). The parser
and the annotators must follow the same rules before a human-reviewed blind
set can measure the EIE-01 gate. The last blind run's quantity precision
drop on JEE Advanced (68 %) is likely a convention disagreement, not a
parser error (a hypothesis; the blind items cannot be inspected).

**Recommendation.** The owner delegates the rulings to the two appointed
mathematics and physics reviewers, with the owner adjudicating, and
approves this principle now: **a number is a quantity if a correct
solution needs it; a number that only names or labels something is not.**
This principle would change the committed convention
(`docs/phase1/EIE-01_ANNOTATION.md` excludes ordinals and numbers written
as words even when a solution needs them), so until the owner rules,
reviewers follow the committed convention and note uncertain items.
Proposed defaults for the reviewers to confirm or change:

| # | Question | Proposed default |
|---|---|---|
| 1 | "Which … is/are" with coded options ("A and B only") | `mcq_single`: one option is chosen |
| 2 | Numbers inside list or statement entries | Not stem quantities; they belong to the option or statement |
| 3 | Counts without the word "integer" | `numerical`, with an integer answer expected |
| 4 | Ordinals ("10th term"), unitless counts, per-event rates | Quantities, dimensionless, when the solution uses them |
| 5 | Fractions as written; "x × 10⁻² mol, find x" | Fractions are one quantity; the coefficient form is a target with a stated scale |
| 6 | Units not parsed yet (kΩ, mmol, S, Å, mmHg, Bq, kWh) | Add them; no ruling needed |
| 7 | Numbers in mathematical objects (coordinates, set elements, limits, matrix orders) | Quantities only if the solution computes with them; matrix orders are not |
| 8 | Equations as constraints; values in a condition | Constraints are data, not quantities |
| 9 | Numbers inside claims being judged | Not stem quantities |
| 10 | Percentage rates per annum | One quantity with unit "%/year" |
| 11 | Ranges of temperature differences | Two quantities (bounds) |
| 12 | Products of constants | One quantity per stated value |
| 13 | "Derive an expression for … in terms of …" | Descriptive, target is an expression |
| 14 | A symbol declared an integer ("k is a non-negative integer. Find k.") | Integer-answer statement when the declared symbol is the target (current behaviour) |

**Alternatives.** The owner rules directly; or the current parser
behaviour is frozen as the convention (fastest, but may encode the
engineering agent's choices as truth).

**Technical consequences.** Each ruling becomes a parser rule and a dev-set
label change, then one blind run on a human-reviewed set.

**Educational and safety consequences.** Wrong conventions would make the
gate measure agreement with the wrong rule. No student is affected until
the gate is met.

**Blocks.** Release of the EIE-01 gate, and the authoring of the next
human-reviewed blind set. Not other development.

## B.4 G-2 — Hosted-model processing of owner content

**Decision required.** Whether owner-authored (and, with B.2,
EIE-authored) content may be sent to hosted AI providers for inference,
and to which providers, under which retention and no-training terms
(`docs/AI_DATA_GOVERNANCE.md` §3.1 and §8).

**Current state.** Pending. The restrictive default holds: no hosted model
is called, owner content reaches only self-hosted models, and none is
running. The owner's stated long-term intention is to allow it with data
protection, retention and no-training restrictions.

**Recommendation.** Keep G-2 pending for now. Phase 1 needed no model, and
the next stage (Part D) needs none either. Decide G-2 when the first
model-dependent feature (the AI tutor or model evaluation) is scheduled,
with a named provider, its current data-retention and training terms, and
the exact content classes. At that point split it into: inference on
EIE-authored knowledge entries; inference on student questions; and
evaluation runs on EIE-Bench (which stays in the owner's private
repository regardless).

**Alternatives.** Grant now for named providers with conditions; or rule
out hosted models permanently (self-hosted only, which needs hardware
spending and a GPU decision under CLAUDE.md §6).

**Technical consequences.** None now. When granted: a provider adapter
behind the existing provider-agnostic gateway, caching, and the
`third_party_ai_processing` use in the licence with `ai_decision_ref`.

**Educational and safety consequences.** Hosted models produce
unverifiable text; any use must go through EIE-04 and the faithfulness
checker, and be labelled as unverified when not verified (CLAUDE.md §5.6).

**Blocks.** The AI tutor and model evaluation (roadmap phases 3 and 4).
Not the next stage proposed in Part D.

## B.5 ADR-032 — Formula verification and answer-verification policy

**Decision required.** Accept, change or reject ADR-032 (Proposed,
2026-12-04), and with it the policy for what "verified" may mean.

**ADR-032 today.** EIE-04 keeps a list of formulas not yet cleared for
verification (the 19 added in P1-M8). A graph that uses one is at most
"unverified", with a note saying why. A formula leaves the list only after
a human-reviewed held-out evaluation of questions that use it meets the
EIE-04 gate.

**Recommendation.** Accept ADR-032, and extend the same principle into an
answer-verification policy covering all formulas:

1. "Verified" means the solution passed every EIE-04 check. It never means
   a human confirmed the answer, and is never shown to students as
   "correct" until the EIE-04 gate is met on a human-reviewed held-out set.
2. Every formula, old or new, gets a clearance state: *not cleared*,
   *cleared for verification* (after a human-reviewed held-out evaluation
   of questions that use it meets the gate), *withdrawn*. The 16 pilot
   formulas from P1-M3 stay usable for verification during development,
   but carry *not cleared* for release purposes until the same evaluation.
3. An answer is shown to students as correct only when it is verified,
   every formula it uses is cleared, the knowledge entries it uses are
   approved, and the end-to-end gate is met.
4. Unverified answers are never shown as correct. If shown at all (for
   example to a reviewer), they are labelled as unverified.

**Alternatives.** Accept ADR-032 only for new formulas (status quo); or
reject it and keep fixing per review (did not converge in seven rounds).

**Technical consequences.** A clearance field per formula (Knowledge Layer
schema change with migration and seed), and a release check that reads it.
Verified coverage on the dev sets stays 69 graphs until formulas are
cleared.

**Educational and safety consequences.** Strictly safer: fewer answers can
reach students as correct until humans have measured them. It turns the
release question into a measurable checklist per formula.

**Blocks.** Release only. Development continues either way.

## B.6 Other pending owner items (carried forward, not new)

Confirm draft syllabi (CBSE 2026-27, JEE Main 2027, NEET 2026); JEE
Advanced official documents; CBSE sample papers and marking schemes; NEET
bulletin PDF; Google Cloud OAuth client; recruit and appoint reviewers
(Part C).

---

# Part C — Human evaluation infrastructure

The full kit is in `docs/reviewers/`. It is ready for the owner to use. No
one has been contacted, and nothing will be sent to anyone outside the
project. Agents and Claude are never reviewers.

| Document | Contents |
|---|---|
| `docs/reviewers/README.md` | Reviewer requirements, review workflow, subject-wise workload, blind-set instructions, adjudication, appointment procedure |
| `docs/reviewers/AGREEMENT_TEMPLATE.md` | Volunteer reviewer agreement (confidentiality, no AI use, rights in labels and comments, conflicts of interest, withdrawal) and adjudicator addendum. Drafted at ₹0; not reviewed by a lawyer |
| `docs/reviewers/BLIND_REVIEW_INSTRUCTIONS.md` | Instructions a reviewer reads before a blind packet |

Summary of the workload in the first round (estimates; the calibration
round measures the real times):

| Subject | Reviewers | First-round items per reviewer |
|---|---|---|
| Physics | 2 | ~32 knowledge entries (formulas, sub-concepts, misconceptions), ~300 solver/verifier items, ~40 parse items |
| Chemistry | 2 | ~9 knowledge entries, ~200 solver/verifier items, ~40 parse items |
| Mathematics | 2 | ~5 knowledge entries, ~100 solver/verifier items, ~40 parse items, convention rulings |
| Biology | 2 | 17 fact cards, ~40 parse/placement items |
| Adjudicators | 1 per subject for engine sets; for Knowledge Layer entries only the owner's accept settles a disagreement (as the code enforces) | Only disagreements |

The solver/verifier set is sized so that about 300 items are answered at
the measured answer rate (about half), which is the minimum for the 1 %
gate with no wrong answer; read per track, each track needs that many. The
52 constants and atomic weights are not in the first round until their
sources have a rights decision (Part B.2).

Explanation ratings and complexity rankings are added once the first round
is complete. Details and the sample sizes behind each number are in the
kit.

---

# Part D — Next-stage proposal

## D.1 How the candidates compare

| Candidate | Value now | Blocked by | Risk if done now |
|---|---|---|---|
| Evaluation infrastructure (reviewer tooling, packets, set assembly) | **Highest**: every gate is blocked on human evidence, and reviewers need working tools on day one | Nothing (tools need no reviewers to build) | Low |
| End-to-end engine integration (behind the platform interface, release-gated) | **High**: the engine is untested as a service; integration finds failure modes no unit test does | Nothing for internal use; release blocked by gates | Low if gated off for students |
| Exam-configuration model (tracks as data, not code) | **High** for the long-term scope (CBSE 8–12, JEE, NEET, NIFT, IIT Foundation, Olympiads) | Nothing | Low; must not implement new tracks yet |
| Knowledge Layer coverage | Medium now: every new entry waits for reviewers, so drafts pile up unreviewed | Reviewers; licence | Medium: volume without review adds risk, not value |
| Solving accuracy | Medium: each fix without human-reviewed evaluation risks overfitting to agent reviews | Human-reviewed held-out sets | Medium |
| Student learning and practice workflows | Medium: platform exists; engine content cannot be shown yet | Gates; licence | Low |
| Adaptive learning | Low now: needs EIE-06 calibration and real attempt data | EIE-06 gate; student data (not allowed yet) | High if built on unvalidated difficulty |

## D.2 Recommended next stage: "Stage E — Evidence and integration"

This does not change the owner's six-phase order (`DEVELOPMENT_ROADMAP.md`
§0). It is the next block of work after the Phase 1 milestones, drawing on
the engine work of Phase 3 and the platform integration of Phase 2. It is
**proposed**; the owner accepts or changes it.

Four workstreams, in this order:

1. **E1 Evaluation infrastructure** (first, no decision needed). Build the
   review tooling the kit describes for the Knowledge Layer and for
   engine sets: packet generation per reviewer, blind forms, comparison,
   adjudication queue and a review dashboard for the owner, reusing the
   EIE-Bench tools (`bench packet`, `bench compare`) and the existing
   review records. Prepare the first-round sets as drafts (agent-written,
   clearly labelled), so reviewers can start the day they are appointed.
   Add formula clearance states if ADR-032 is accepted. Where
   human-reviewed blind sets live is proposed here: in the owner's private
   repository, like EIE-Bench (decision B4), with the owner running the
   frozen engine against a local copy under `EIE_BLIND_EVAL=1` and sharing
   aggregates only. The agent-written blind and held-out sets already in
   `eval/engine/` are spent, and are kept out of engineering reads only by
   convention and agent instructions; E1 adds a read-blocking hook for them.
2. **E2 Engine service integration** (internal only). Put EIE-01 → EIE-05
   behind one engine interface in `src/server/engine/`, called from the
   platform through a typed service, with a release flag per capability
   that stays off for students until its gate is met. Add an internal
   reviewer view that shows engine output with honest labels (verified,
   unverified, abstained). Measure latency and failure handling.
3. **E3 Exam-configuration model.** Move track definitions (syllabus
   version, marking scheme, question formats, difficulty calibration
   placeholder, ads policy flags) into versioned configuration records per
   track, with the four current tracks migrated without behaviour change.
   Future exams (CBSE 8–10, IIT Foundation, NIFT, Olympiads) become new
   configuration records later, never edits of another track's records.
   No new track is implemented in this stage. This is an architecture
   change, so it starts with a Proposed ADR and is implemented only after
   the owner accepts it.
4. **E4 Targeted coverage**, only where the first review round will look:
   the chapters the first-round sets cover, so reviewers' time clears
   entries that the engine actually uses.

Not in this stage: new exam tracks, adaptive learning, any model, any
student-facing engine output, any deployment.

## D.3 Exit criteria for the stage

- Reviewer tooling tested end to end on synthetic items, with the owner
  able to run a full packet → review → compare → adjudicate → freeze cycle.
- First-round sets assembled and ready for reviewers.
- Engine reachable through one service interface, internal-only, every
  capability behind a release flag that is off; integration and E2E tests
  green; latency measured.
- Track configuration records in place for the four current tracks, with
  pgTAP and unit tests showing no behaviour change and no cross-track
  leakage.
- No gate claimed as met.

## D.4 Shared engine, separate exam configurations

The engines stay shared and track-neutral: understanding, solving,
verification, explanation and complexity do not depend on the exam. What
differs per exam lives only in configuration and mapping records: which
chapters a track teaches, its syllabus version, its marking scheme, its
question formats, its difficulty calibration and its patterns. Shared
content is linked through explicit mapping tables (CLAUDE.md §5.4).

---

# Part E — What happens next without any decision

Under the standing authorization, within the boundaries (no external
models, no spending, no deployment, no live student data, no bypass of
human validation):

1. Merge this closure package (docs only).
2. Start workstream E1 (evaluation infrastructure), then E2 (internal
   engine integration, within ADR-030), as small reviewed PRs. Neither
   needs Part B decided.
3. Draft the ADR for E3 (exam-configuration model) as Proposed; implement
   it only after the owner accepts it.
4. Not started until the owner decides: any licence change, ADR-029
   adoption, EIE-01 convention changes beyond adding units, formula
   clearance as policy (ADR-032), anything needing G-2.

**Proposed registry change for B.2** (not applied; for the owner's review):

```yaml
      - code: eie-engineering-knowledge-v1
        basis: owner_authored
        status: active
        licence_name: EIE-authored knowledge
        licensor: EIE owner
        decided_by: owner
        decided_on: <date of the owner's confirmation>
        permitted_uses: [store, display, derive_questions]
        conditions:
          - "EIE-authored" includes entries drafted by EIE engineering, including Claude, in EIE's own words; never copied from a textbook or commercial book
          - an entry's uses apply only to a version with status approved after two independent reviewers accepted it (review bound to version and content hash); enforced by the checker and the seed
          - store covers the engine's internal computation and verification; derive_questions covers original questions and explanations; display covers showing them
          - draft entries may be used inside the engine for development and tests only, never shown to students or used for student-facing output
          - no AI retrieval, model evaluation, AI training or third-party AI processing until the owner grants them (G-2, G-3)
```
