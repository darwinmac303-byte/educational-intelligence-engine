# Phase 1 approval record

Consolidates the owner's Phase 0 closure and Phase 1 decisions of
2026-12-03. The owner's message is the source; where this file and the
message differ, the message wins and this file is corrected.

Specification reviewed: "EIE Phase 1 technical architecture and
implementation specification" (Claude Doc, 2026-12-03). Architecture record:
ADR-030.

## 0. Standing authorization (2026-12-03, later the same day)

The owner authorized autonomous execution of Phase 1: BUILD → TEST →
EVALUATE → IMPROVE → VALIDATE → CONTINUE through P1-M1..P1-M8 without
routine approval stops, and merging routine internal PRs when all seven
conditions hold: (1) within the approved architecture and scope; (2) all
required CI green on the exact final commit; (3) relevant tests and
security checks pass; (4) no unresolved high-severity issues; (5) no
protected benchmark content, credentials or private data exposed; (6) no
unapproved spending, external services or production changes; (7) no
required human educational or legal review bypassed. Each merge commit is
recorded in PROGRESS.md and CI on main is checked after it.

The boundaries of §5 stay mandatory, and also: no contacting reviewers,
teachers, publishers, lawyers or organisations; no changing licence or
rights classifications without review; agent-generated labels, items,
cards and explanations never certify themselves or count as human
validation; no claim that a release gate is met without independent
human-reviewed evidence. ADR-030 accepted by number; ADR-029 direction set
(in-house now, comparison of ≥ 200 problems in P1-M3, nerdamer-prime only
if supported); ADR-028 stays deferred.

## 1. Owner decisions

| # | Decision | Status | What it means in practice |
|---|---|---|---|
| 1 | Architecture: shared Question Representation, Knowledge Layer, six-engine architecture, independent verification, abstention rules | **APPROVED**; ADR-030 **Accepted** by number | Built as specified |
| 2 | Implementation order P1-M1 → P1-M8 | **APPROVED** | Milestones run in that order, each a stacked PR with tests, docs and its own evaluation report |
| 3 | Symbolic algebra | **Direction set**, dependency not approved | In-house interface and implementations now; ≥ 200-problem comparison in P1-M3; nerdamer-prime adopted only if the evaluation and the independent verifier support it |
| 4 | ADR-028 local embeddings | **DEFERRED** | Implement and benchmark the non-embedding improvements first; propose embeddings only with measured evidence of a meaningful gain |
| 5 | Independent evaluation | **APPROVED as a process** | Two independent subject reviewers, the owner overseeing, disagreements to an adjudicator; ₹0; agent self-validation never replaces human review (§4) |
| 6 | Evaluation targets | **APPROVED as provisional release gates** | No automatic placement, verified-answer claim or authoritative explanation bypasses its gate (§2) |
| — | Knowledge Layer | **Required**, treated as a core long-term asset | Scope and entry rules in §3 |
| — | PR #14 | **Approved to merge once all checks are confirmed** | Merged 2026-12-03 as `0903a23` after re-verification (§6) |
| — | PR #5 | Separate approval needed | Protections, conflicts and CI confirmed before asking (§6) |
| — | PR #15 | Classifier stays a suggestion system until it meets the release targets | Enforced in code: `CLASSIFIER_RELEASE_GATE.met = false` (§6) |

## 2. Provisional release gates

Each capability is measured on its own development set and on a blind set
written by someone other than its author, reported per track with counts.
A gate counts as met only on a blind set whose labels or keys were reviewed
by two independent humans with adjudication (§4).

| Capability | Release gate (provisional) | What is blocked until it is met |
|---|---|---|
| EIE-01 Understanding | Format ≥ 98 %, quantity F1 ≥ 95 % | Using a parse without human confirmation |
| EIE-02 Placement | Subject ≥ 95 %, chapter ≥ 85 %, precision when confident ≥ 95 %, coverage ≥ 60 %, not-taught placed ≤ 5 % | Any automatic placement (already enforced in code) |
| EIE-03 Solving | Wrong among answered ≤ 1 %; coverage reported | Showing an engine-solved answer to students |
| EIE-04 Verification | Catch ≥ 99 %, false alarms ≤ 2 % | Any "verified" claim shown to students |
| EIE-05 Explanation | Faithfulness 100 %, reviewer acceptance ≥ 90 % | Presenting an explanation as authoritative |
| EIE-06 Complexity | Spearman ≥ 0.6 with expert order | Using the profile for difficulty labels or adaptive selection |
| End to end | Unverified answers shown as correct = 0 | Any student-facing release |

## 3. Knowledge Layer requirements

### 3.1 Stores

| Owner's requirement | Store | Status today | Milestone |
|---|---|---|---|
| Curriculum and syllabus relationships | Curriculum graph: per-track syllabus versions, units, chapters, topics; explicit cross-track mapping tables | Implemented (draft syllabi; JEE Advanced not yet mapped) | Exists; extended in P1-M1 |
| Concepts and sub-concepts | Concept library with a parent/child hierarchy | Flat library of about 140 concepts (PR #15) | P1-M1 adds sub-concepts |
| Prerequisite relationships | Concept graph: `prerequisite` and `explains` edges | New | P1-M1 schema, P1-M7 content |
| Formula libraries and validity conditions | Formula library: engine expression, variables with dimensions, validity conditions, concept id, tracks | New | P1-M1 schema, P1-M3 pilot, P1-M8 coverage |
| Mathematical and scientific constants | Constants table citing its published source | Units implemented; constants new | P1-M1 |
| Chemical data | Elements, atomic masses, common species from official public data | New | P1-M1 schema, P1-M3 pilot |
| Biology and factual knowledge cards | Fact cards in EIE's own words, each citing the syllabus topic it serves | New | P1-M1 schema, P1-M8 coverage |
| Common misconceptions | Misconception catalogue per concept | New | P1-M1 schema, P1-M5 use |
| Verified solution graphs | Verified solution bank: graphs that passed EIE-04 and human review | New | P1-M4/M5 |
| Question-to-concept relationships | Question–concept links with role (tests, uses, distractor-targets) | New | P1-M1 schema, P1-M7 use |

### 3.2 Every entry carries

- **Provenance**: origin class, author, source (citation or "EIE-authored"),
  licence and the content-registry source id (ADR-026 tiers).
- **Version**: entry version plus the store version; changes only through
  reviewed PRs (files in the repository mirrored into the database by
  migration or seed, never edited in place).
- **Validation status**, using the fixed status words: draft →
  agent-prechecked → reviewed (two independent reviewers) → adjudicated →
  approved; plus retired. Agent pre-checks never count as a review.
- **Usage permissions**: which uses the licence permits (display, internal
  computation, retrieval, evaluation, training), inherited strictly by
  anything derived from the entry.

### 3.3 Track separation

- Track-neutral facts (a concept, a formula, a constant) are stored once.
  Whether a track teaches them is a separate, explicit per-track mapping
  (like the concept cards), never implied.
- Syllabi, marking schemes, difficulty calibration and exam patterns are
  stored **per track** and never shared by default. CBSE, JEE Main, JEE
  Advanced and NEET each get their own records; a future track is added as
  a new set of records, not by editing another track's.
- JEE Advanced stays unmapped until the official documents are supplied;
  until then it abstains.

### 3.4 Licensing

No copyrighted commercial preparation book is downloaded, copied, ingested
or used for training without explicit permission. NCERT and publisher books
are not copied. Fact cards and misconceptions are EIE's own wording. The
existing licensing restrictions (CA-1..CA-5, ADR-026, G-2) continue.

## 4. Independent evaluation process

### 4.1 Roles

| Role | Who | Does | Never does |
|---|---|---|---|
| Owner (overseer) | darwin reddy | Appoints reviewers and adjudicators, signs off each blind set and each gate result, sees aggregate reports | Acts as a blind reviewer on items they wrote |
| Reviewer A and B | Two independent subject experts per subject, not the item author, not each other's supervisor | Label or solve each item blind, on separate forms, without seeing the engine's output or each other's answers | Use any AI tool on the items |
| Adjudicator | A third subject expert, or the owner where the owner did not review the item | Settles A/B disagreements by computation or a cited source; records the reason | Overrule by vote |
| Agents (Claude) | Drafting and checks | Draft items, run mechanical pre-checks (schema, recomputed keys, duplicates), assemble packets, compute statistics | Count as a reviewer, approve an item, or label a blind set used for a release gate |

### 4.2 Flow per blind set

1. EIE (or the owner) drafts items; agents pre-check mechanically.
2. Packets go to Reviewer A and B separately, blind to each other and to
   the engine.
3. Agreements are accepted; disagreements go to the adjudicator.
4. The owner signs the frozen set; its SHA-256 is committed; the items stay
   in the owner's private repository if they are benchmark items.
5. The engine is frozen, then run once with `EIE_BLIND_EVAL=1`; aggregates
   only are reported. The set is then spent for tuning decisions.

### 4.3 Requirements that cannot be met at ₹0 without help

| Requirement | Why it matters | At ₹0 it needs |
|---|---|---|
| Up to 8 subject reviewers (2 each for physics, chemistry, mathematics, biology) plus adjudicators | Every gate in §2 needs human-reviewed sets | Volunteers the owner recruits (for example teachers), or the owner. **Paid commissioned experts would need a spending decision.** |
| Written reviewer agreements (confidentiality, rights in their labels and comments, no AI use) | CA-4: commissioned work needs written agreements; protects private items | A template EIE can draft for free; **a lawyer's review would cost money and needs approval** |
| Reviewer time for explanation ratings (EIE-05) and ranking pairs (EIE-06) | These have no computable answer | Volunteer time; the volume will be sized per milestone |
| Hindi/Hinglish review (future) | Not in scope now (English only) | Not needed yet |

Until reviewers exist, agent-built sets give **engineering indicators
only**. Classifier v3's blind results (labelled by an independent agent)
are indicators, not release-gate evidence.

## 5. Execution rules (in force for all of Phase 1)

₹0 spending; no external AI APIs while G-2 is pending; no hosted model
calls; no real student data; no production deployment or production
services; no changes to private benchmark protections; no automatic
placement when confidence or evaluation targets are insufficient; no
merging or deployment without the required approval; no new dependency
without an ADR line and the owner's approval where the owner reserved it
(symbolic algebra, embeddings).

## 6. PRs and merge order

*Snapshot of 2026-12-03. Since then #15, #16 and #5 have merged (`35aecfa`, `5975349`, `071dc08`); current status: `docs/status/EIE_MASTER_STATUS_REPORT.md`.*

| Order | PR | Base | State (2026-12-03) | Needs |
|---|---|---|---|---|
| 1 | #14 foundation and stabilisation (contains #6–#13) | main | **Merged** as `0903a23` after re-checking ancestry, migrations and CI on the exact merge result; #6 auto-marked merged, #7–#13 closed as included (no commits beyond main) | — |
| 2 | #15 classifier v3, release gate | main (retargeted after #14) | Open | Green CI on its head; owner approval to merge |
| 3 | Phase 1 approval record and ADR-029/030 (this PR) | #15's branch | Open | Merges after #15; owner approval |
| independent | #5 EIE-Bench 0.5-B | main | Open; main merged into it, conflicts resolved | Green CI; separate owner approval |

#5 and #15 touch different areas (eval/ and docs vs. the engine); either
can merge first. If #5 merges first, #15 and this PR need a docs merge of
PROGRESS.md and DECISIONS.md, keeping both sides.

## 7. Phase 1 milestone execution checklist

Every milestone: stacked PR; typecheck, lint, unit and integration tests;
docs updated per CLAUDE.md §9; its own evaluation report with dev and
blind numbers per track; ₹0; no models; nothing deployed.

- [x] **P1-M1 Contracts and knowledge schemas.** (Implemented and tested 2026-12-03; `docs/phase1/P1-M1_REPORT.md`.) QR and SolutionGraph
  types and run trace; schemas, loaders and migrations (with RLS and pgTAP)
  for every store in §3.1, including sub-concepts, prerequisites and
  question–concept links; entry envelope of §3.2. Exit: schemas validated,
  sample entries load, track-separation tests pass.
- [x] **P1-M2 EIE-01 deterministic understanding.** (Implemented and tested 2026-12-03; gate not met; `docs/phase1/P1-M2_REPORT.md`.) Parser for formats,
  quantities, targets; annotated development set; blind parse set drafted
  for human review. Exit: dev numbers reported; gate status stated.
- [x] **P1-M3 EIE-03 solver core.** (Implemented and tested 2026-12-03; gate not met; ADR-029 awaiting the owner; `docs/phase1/P1-M3_REPORT.md`.) Plan search and execution over a pilot
  formula library (kinematics, mole concept, algebra and calculus basics);
  symbolic interface with in-house parts; library adoption only after the
  owner decides ADR-029. Exit: solved/abstained counts, zero unverified
  answers shown as correct.
- [x] **P1-M4 EIE-04 verifier battery and mutation harness.** Exit: catch
  rate and false alarms on mutation sets.
- [x] **P1-M5 EIE-05 explanations from graphs** with the faithfulness
  checker. Exit: faithfulness measured; human ratings once reviewers exist.
  (Faithfulness measured on development sets; human ratings pending.)
- [x] **P1-M6 EIE-06 complexity profile** with the expert-ranking set
  design. Exit: profile computed; ranking evaluation once reviewers exist.
  (Profile computed; ranking design and evaluation code ready; no judgements yet.)
- [x] **P1-M7 EIE-02 integration.** Feedback from solutions, topic tags,
  concept graph; benchmark of the non-embedding improvements. Embeddings only
  if the evidence justifies proposing them. (Built and benchmarked on
  development data; embeddings not proposed.)
- [ ] **P1-M7 blind set v4** (human-reviewed). Blocked: no appointed reviewers.
- [x] **P1-M8 Checkpoint.** End-to-end evaluation; report to the owner.
  (End-to-end evaluation on development data; report
  `docs/phase1/P1-M8_REPORT.md`.)
- [ ] **P1-M8 Coverage.** Extend formulas and fact cards to remaining
  chapters. Partial: 35 formulas and 17 fact cards, all drafts; most
  chapters still have none (coverage table in the P1-M8 report).

- [x] **Phase 1 engineering closure** (2026-12-04): closure report,
  decision document, reviewer kit and next-stage proposal
  (`docs/phase1/PHASE1_CLOSURE.md`, `docs/reviewers/`). The milestones'
  engineering is complete; blind set v4 and coverage above remain open;
  **no release gate met**; educational validation not done.

## 8. Remaining blockers and owners

*Snapshot of 2026-12-03/04; the first row (merge approvals) is resolved. Current list: `docs/status/EIE_OPEN_DECISIONS.md`.*

| Blocker | Blocks | Owner |
|---|---|---|
| Merge approval for #15, this PR, and #5 | Main carrying v3 and the record | darwin reddy |
| Independent subject reviewers and adjudicators (volunteers at ₹0) | Every release gate; blind set v4; EIE-05/06 evaluation | darwin reddy (recruit); EIE drafts packets and agreements |
| ADR-029 symbolic algebra decision | Calculus coverage in P1-M3 beyond derivatives | darwin reddy |
| G-2 (external model processing) | Any model use, including local embeddings over EIE content | darwin reddy |
| Confirm draft syllabi (CBSE 2026-27, JEE Main 2027, NEET 2026) | Placements and not-taught decisions leave draft status | darwin reddy |
| JEE Advanced official documents | Any JEE Advanced mapping | darwin reddy |
| CBSE sample papers and marking schemes; NEET bulletin PDF | Per-track marking schemes and patterns | darwin reddy |
| Branch protection unavailable (free private plan) | Enforced reviews; merges guarded only by owner approval | darwin reddy (plan choice; costs money, so not assumed) |
| Knowledge Layer authoring volume | Coverage beyond pilot chapters | EIE (drafting); reviewers (approval) |
| Knowledge Layer licence (owner's statement of 2026-12-04 differs from the registry and the code; `PHASE1_CLOSURE.md` B.2) | Any effective use of EIE-drafted entries | darwin reddy |
| Rights decision for CODATA and IUPAC sources (no licence recorded) | Any effective use of the 52 constants and atomic weights | darwin reddy |
| EIE-01 convention rulings (14 questions) | The EIE-01 gate; the next human-reviewed blind set | darwin reddy, with appointed reviewers |
| ADR-032 decision | Formula clearance policy for any "verified" claim | darwin reddy |

## 9. Confirmation

As of this record: no Phase 1 implementation (P1-M1 onwards) has started;
nothing is deployed; no production service is connected; no dependency was
added (the symbolic-algebra spike ran in a scratch folder outside the
repository); no external or hosted model was called; no money was spent;
private benchmark protections are unchanged. The only code change since the
deliverables is the classifier release gate in PR #15, which removes an
automatic behaviour rather than adding one.
