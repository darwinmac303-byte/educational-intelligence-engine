# EIE Next-Stage Roadmap (recommendation)

**Date:** 2026-12-09. **Status: PROPOSED, NOT APPROVED.** Nothing here
starts until the owner reviews it. Companion to
`EIE_MASTER_STATUS_REPORT.md`.

## 1. What the sequence must respect

1. **The binding constraint is human evidence, not code.** Every release
   gate, every content approval and every Knowledge Layer entry waits for
   independent human reviewers. No amount of engineering removes that.
2. **Owner decisions gate specific work** (`EIE_OPEN_DECISIONS.md`):
   Knowledge Layer licence wording, the 52 constants, ADR-032, EIE-01
   conventions, syllabus confirmation, security decisions, G-2.
3. **Long-term architecture to preserve:** one shared engine; separate,
   versioned exam configurations; a centralised, governed Knowledge Layer;
   independent educational evaluation; separate admin and student
   experiences.
4. **Do not activate tracks early.** Long-term scope is CBSE 8–12, JEE
   Main, JEE Advanced, NEET, NIFT, IIT Foundation and Olympiads; only
   configuration records are added ahead of need, never activations.
5. **Boundaries unchanged:** ₹0, no external AI, no deployment, no real
   students, no acceptance of pending ADRs on the owner's behalf.

## 2. The nine candidate priorities, evaluated

| # | Priority | Depends on | Value now | Recommended position |
|---|---|---|---|---|
| 7 | Evaluation and independent human validation | Reviewers (owner); item authoring; EIE-01 conventions; ADR-032 | **Highest**: the only way any capability can reach students; tells us what to fix | **Start now** (owner-side), engineering support in Stage V |
| 1 | Completing the shared engine | Evidence of where it fails; KL licence for released use | Medium: more engine without measurement repeats the Phase 1 verifier loop | Only targeted fixes after measurement; no new engines |
| 4 | End-to-end engine integration (internal) | ADR-033 (done); engine service design (done) | **High**: turns separate modules into one system staff can use; no gate needed for internal, labelled use | **Stage I**, in parallel with V |
| 5 | Admin dashboard completion | Version-bound approvals; engine service for "Analyse" | High for the pieces the evidence pipeline needs (question editor, review queue, curriculum confirmation); low for the rest | Build only what Stages V and I need; student management (PF-9) before real users only |
| 2 | Knowledge Layer coverage | KL licence; reviewers to approve entries | Medium: drafts no one can approve add review backlog | After the licence decision, targeted at the chapters of the first review round |
| 3 | Question understanding and solving accuracy | Human-reviewed sets showing real error modes; EIE-01 conventions | Medium, but **must follow** measurement | After the first human-reviewed run |
| 6 | Student learning and practice workflows | Reviewed questions; confirmed syllabi; track activation (owner) | Medium: UI can be built on synthetic accounts, but has nothing real to show | **Stage L**, after C, on synthetic accounts and reviewed content only |
| 8 | Adaptive learning foundations | Real response data; EIE-06 gate; calibrated difficulty | Low now: nothing to adapt from | Later; contracts only until real data exist |
| 9 | Future examination expansion | Everything above; verified content per track | Low now | Last; configuration records only, never activation without the owner |

## 3. Recommended sequence

### Stage C — Consolidate (about 1–2 weeks of engineering; starts on approval)

Clears debt that would otherwise contaminate every later stage. No owner
decision blocks it.

| Step | Why | Done when |
|---|---|---|
| C1 Refresh the engine evaluation baseline, and make `eval:engine` treat spent blind sections as "not run" rather than regressions | The regression gate has been red since 2026-12-03 and cannot catch a real regression (R-T3) | `check:full` can pass; a planted regression fails it |
| C2 Finish PF-5 slice 2: question versions and approvals bound to the exact version; refuse service-role publishing except synthetic fixtures; audit service-role writes | Closes security review gaps §6 and §7; the paused commit is the start | pgTAP tests for each rule; the failing DB test resolved |
| C3 List the owner's account(s) in `private.owner_accounts` (local) | The intake "owner does not count" rule is currently a no-op | Test shows owner approval is refused |
| C4 Review-model design: one approval record shape (subject, exact version hash, reviewer, decision, reason) used by Knowledge Layer, questions, intake and evaluation | Four mechanisms today (R-T2); a fifth is being drafted | Design doc + ADR (Proposed); migration only after owner review |
| C5 Rename or retire the older engine's "verify" (answer-key check) so "verified" has one meaning | Two meanings of "verified" (R-E3) | One term per meaning in code and UI |
| C6 Documentation consolidation: `PROGRESS.md` restructured to a current-state page plus a dated log; superseded documents marked | Drift (R-G2) | Each status stated once |
| C7 Blind-file read hook (Stage E1 follow-up) | Agents must not be able to read blind sets | Hook + test |
| C8 Engine reads exam configuration through an interface (ADR-033 item 3), track list no longer hard-coded | Separation between engine and exam rules is currently by absence | Engine tests run per configuration |

**Owner, in parallel (decisions, no engineering):** approve the Knowledge
Layer licence wording and the constants decision; accept/amend ADR-032;
batch-review the fourteen Proposed ADRs code depends on; confirm or
correct the three draft syllabus maps; decide the reviewer route.

### Stage V — Evidence (starts when at least two reviewers exist for one subject)

Start narrow so that the first measurement is complete rather than broad.
Recommended pilot: **JEE Main Physics** (most formulas, numerical items,
official +4/−1 marking, registered official papers and final keys).

| Step | Output |
|---|---|
| V1 Calibration round: 8 items through the whole reviewer workflow | Measured minutes per item; replaces the 45–85 h estimate |
| V2 EIE-01 convention rulings applied (owner) | Parser and annotation aligned |
| V3 Item authoring by someone other than the engine's author (owner's choice of who) | First held-out set, physics share |
| V4 Two blind reviews + adjudication; owner signs the freeze | First human-reviewed set |
| V5 One frozen run of the current engine | First real numbers per gate, with confidence bounds |
| V6 Knowledge Layer first review round (after licence decision): the ~32 physics entries | First approved entries |

### Stage I — Internal engine integration (parallel with V; engineering only)

| Step | Output |
|---|---|
| I1 Engine service `analyseQuestion` (QR in, QR out), cache keyed by content hash and versions | One entry point; no route calls engines |
| I2 Admin question editor "Analyse": format, quantities, placement suggestion, solution, verdict, complexity, every field labelled "suggestion, gate not met" | Engine useful to staff now, safely |
| I3 Intake segments → draft questions through the editor | Intake and question bank joined |
| I4 Per-capability, per-track release flags in the configuration, all off, enforced in the service | The switch the owner will one day use |

Nothing in Stage I is shown to students.

### Stage L — Core student learning loop (after C; content-gated)

Onboarding (track, class, goals), Home, Learn (track → subject → chapter
with progress), practice from **reviewed** questions only, review with
stored keys and human-reviewed explanations, Progress with confirmed and
preliminary results apart. Synthetic accounts until the owner approves
real users. Password recovery and MFA for staff belong to the security
work below, not here.

### Before any real student (owner-gated, not scheduled)

Security review blocking items (staff TOTP MFA, rate limits, audited
student reads, DPDP consent/export/deletion, retention, backups and a
tested restore, legal review), a hosted environment decision, and track
activation by the owner.

### Later

- Knowledge Layer coverage beyond the first review round, chapter by
  chapter as reviewers approve.
- Solver and understanding accuracy work driven by the V5 error list.
- Adaptive learning: data contracts first, policies only with real
  responses and the EIE-06 gate.
- G-2 decision when the first model-dependent feature is scheduled.
- New tracks (JEE Advanced map first, then CBSE 8–10, NIFT, Olympiads,
  IIT Foundation) as configuration records; activation only by the owner.

## 4. Dependency view

```
Owner decisions ──┬─► KL licence + constants ─► V6 KL review ─► KL coverage
                  ├─► ADR-032 ─► release-verified policy
                  ├─► EIE-01 rulings ─► V2
                  └─► reviewers ─► V1 ─► V3 ─► V4 ─► V5 ─► accuracy work
Stage C ─┬─► C2 versions/approvals ─► I2/I3 editor + intake join ─► Stage L content
         ├─► C8 engine reads config ─► I4 release flags
         └─► C1 baseline ─► every later measurement
Security items + owner ─► real students ─► adaptive (needs data) ─► track expansion
```

## 5. What this plan deliberately does not do

- It does not grow the engine before it is measured.
- It does not build adaptive learning, mocks or new tracks first, even
  though they are the most visible features.
- It does not create more review mechanisms; it merges them.
- It does not add documents faster than it consolidates them.
