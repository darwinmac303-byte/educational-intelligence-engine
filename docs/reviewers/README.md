# EIE reviewer kit

Status: **Prepared, not in use.** No reviewer has been appointed, contacted
or sent anything. The owner recruits and appoints reviewers; this kit is
what the owner uses to do it. Drafted 2026-12-04 by Claude (engineering).
Part of the Phase 1 closure package (`docs/phase1/PHASE1_CLOSURE.md`,
Part C).

Rules that do not change:

- Only people the owner appoints review. Claude, other agents and any AI
  tool are never reviewers, adjudicators or judges, and their output never
  counts as human validation (`docs/PHASE1_APPROVAL.md` §4).
- The owner never reviews an item they wrote. The owner may adjudicate an
  item they did not review.
- Nothing is sent to anyone outside the project by Claude. The owner sends
  invitations, agreements and packets.
- At ₹0, reviewers are volunteers. Paying reviewers, or a lawyer reviewing
  the agreement, needs a separate spending decision by the owner.

Contents: §1 requirements · §2 appointment procedure · §3 review workflow ·
§4 adjudication · §5 subject-wise workload · §6 blind sets · §7 records and
privacy. Templates: `AGREEMENT_TEMPLATE.md`,
`BLIND_REVIEW_INSTRUCTIONS.md`.

## 1. Reviewer requirements

### 1.1 Roles and numbers

| Role | Number | Does |
|---|---|---|
| Subject reviewer | 2 per subject: physics, chemistry, mathematics, biology (8 in total) | Reviews Knowledge Layer entries; solves, labels or rates blind items |
| Adjudicator | 1 per subject, or the owner where the owner did not review the item | Settles disagreements between the two reviewers on engine sets. For Knowledge Layer entries, only the owner's accept settles a disagreement (`src/server/knowledge/check.ts`); a subject adjudicator advises the owner |
| Owner | darwin reddy | Appoints, signs off sets and results, sees aggregate reports |

A reviewer may cover two subjects only if fully qualified in both, and
never reviews the same item twice under two roles.

### 1.2 Qualifications (per subject)

Required:

- A degree in the subject (or a closely related one), **and**
- at least two years of teaching or examining the subject at Class 11–12
  level, or for JEE Main, JEE Advanced or NEET preparation; **and**
- current familiarity with the track's syllabus (CBSE 2026-27, JEE Main
  2027, NEET (UG) 2026). JEE Advanced is not required yet, because it is
  not mapped until its official documents are supplied.

Preferred: experience setting or marking question papers; experience with
more than one track; for mathematics, comfort with formal conventions
(needed for the EIE-01 convention rulings).

Adjudicators: the same requirements, plus at least five years' experience,
and not a supervisor, employee or relative of either reviewer.

### 1.3 Independence and conflicts

A person cannot be a reviewer if they:

- wrote, edited or commented on the items they would review;
- work for, or have a financial interest in, a coaching institute,
  publisher or exam-preparation business that competes with EIE, unless
  the owner records the conflict and still appoints them;
- are a supervisor, employee or close relative of the other reviewer of
  the same subject;
- intend to use any AI tool on the items.

Each reviewer declares conflicts in the agreement (Schedule A) and again
per packet if anything changes.

### 1.4 Working conditions

- English only (owner decision B1).
- Reviewers work alone, on their own packets, without discussing items
  with the other reviewer before both have submitted.
- No AI tools of any kind on items, keys or forms (search engines for a
  fact check are allowed only after the blind solve, and the source is
  cited).
- Reviewers keep items confidential (agreement §2).

## 2. Appointment procedure

1. **Shortlist.** The owner identifies candidates (for example teachers the
   owner knows). Claude does not search for, contact or profile people.
2. **Invitation.** The owner sends the invitation text in
   `AGREEMENT_TEMPLATE.md` (Part 1), with the agreement attached.
3. **Qualification check.** The owner checks §1.2 and §1.3 from the
   candidate's own statement (Schedule A). Evidence stays with the owner,
   not in git.
4. **Agreement.** The candidate signs the agreement. The signed copy is
   stored in the owner's private storage; git holds only its path and
   SHA-256, as for other agreements (`docs/CONTENT_PIPELINE.md`, CA-4/CA-5).
5. **Reviewer id.** The owner assigns a pseudonymous id (`reviewer:<id>`,
   for example `reviewer:phy-a`). Names never appear in the repository.
6. **Registration.** The owner adds the id to `knowledge/reviewers.yaml`
   in a commit of their own. The file is owner-controlled: a guardrail
   refuses agent commits to it, and `scripts/dev/merge-pr.mjs` never
   self-merges such a change.
7. **Calibration round.** Each new reviewer does a short calibration packet
   (5 synthetic or already-adjudicated items, never counted) and a short
   call with the owner on the conventions. Their minutes per item are
   recorded to size the real workload.
8. **First packet.** Only after calibration.

Removal: the owner removes the id from `reviewers.yaml`. Their past reviews
stay in the record with their id; reviews of unfrozen items are discarded
and re-done.

## 3. Review workflow

The same workflow serves Knowledge Layer entries, engine evaluation sets
and EIE-Bench. Tools that already exist are named; tools still to build
are listed in §3.4.

### 3.1 Knowledge Layer entries

1. Claude drafts the entry (`status: draft`, `author: agent:claude`) and
   runs the mechanical checks (`npm run data:validate`). That makes it
   `agent_prechecked` at most; it is never a review.
2. The owner sends the entry to two reviewers of its subject.
3. Each reviewer checks, without seeing the other's review:
   - **Formulas**: the expression, every variable's meaning and unit,
     validity conditions (when the formula does not apply), and which
     chapters of which tracks teach it.
   - **Constants and elements**: value, unit and the cited source.
   - **Fact cards**: the fact is correct at the level of the stated
     syllabus, worded in EIE's own words (not copied from NCERT or any
     book), and mapped to the right chapter.
   - **Misconceptions**: the wrong idea is real and common, and the
     correction is right.
4. Each reviewer records one outcome per entry version: `accept`,
   `revise` (with what to change) or `reject` (with why).
   `npm run knowledge:review-stub -- <id> <reviewer> <outcome>` prints a
   record bound to the entry's version and content hash. The owner commits
   review records; agent commits that add them are refused.
5. Two `accept`s from different people on the same version, with no
   outstanding `reject` or `revise`: `reviewed`. A disagreement goes to
   adjudication (§4); the owner's accept settles it (`adjudicated`). Any
   edit makes a new version, which voids earlier reviews.
6. The status is then raised to `approved` in an owner-committed change
   (two accepts; over an outstanding objection only with the owner's
   accept), checked by `npm run data:validate`. Only approved entries,
   under an active licence, can ever be shown to students.

### 3.2 Engine evaluation sets (EIE-01 to EIE-06)

1. **Draft.** Claude or the owner drafts items to a blueprint (§5), per
   track, with quotas for items the engine can and cannot handle. Agents
   pre-check mechanically (schema, recomputed keys, duplicates).
2. **Blind work.** Each reviewer receives a packet with questions only, and
   produces their own answers or labels on a separate form, without the key,
   without the engine's output and without the other reviewer's form
   (`BLIND_REVIEW_INSTRUCTIONS.md`).
3. **Key check.** After submitting the blind form, the reviewer opens the
   key sheet and completes the checklist: clear wording, one defensible
   answer, sufficient data, key correct, solution correct, in the track's
   syllabus, difficulty right for the track, no copied text.
4. **Compare.** Items where both reviewers accept and both blind answers
   match the key are ready. Anything else goes to adjudication.
5. **Freeze.** The owner signs the frozen set; its SHA-256 is committed.
   Benchmark items stay in the owner's private repository (owner decision
   B4).
6. **Run once.** The engine version is frozen first, then run once with
   `EIE_BLIND_EVAL=1`; only aggregate results are reported. The set is
   then spent for tuning decisions.

### 3.3 Ratings and rankings

- **EIE-05 explanations**: each reviewer rates each explanation
  accept / revise / reject against a short rubric (correct, complete, clear,
  right level for the track), blind to the other reviewer.
- **EIE-06 complexity**: judges compare two question stems and pick the
  harder one for the stated track, on the planned pairs only
  (`docs/phase1/EIE-06_RANKING_DESIGN.md`). Judgements are owner-committed
  under `eval/engine/rankings/`.

### 3.4 Tooling

Built (2026-12-04, synthetic data only): the review store and
`npm run review` (registry, deterministic assignment, blind packets, key
sheets and forms, form checks, status, adjudication queue, agreement,
reports, workload, hash-chained audit log, freeze manifests, Knowledge
Layer review records). See `INFRASTRUCTURE.md`. Also: EIE-Bench
`bench packet`, `bench compare`, `bench freeze` (Python, `eval/`);
`knowledge:review-stub`; the EIE-06 ranking evaluation.

Still open: a hook that blocks agent reads of committed blind and held-out
sets (§6).

## 4. Adjudication

1. A disagreement is any item where the two reviewers' outcomes differ, or
   either blind answer does not match the key, or a form is unreadable.
2. The adjudicator sees both forms, the key and the item, and decides
   **by computation or a cited source, never by vote or seniority**.
3. The adjudicator records: the decision (`accept`, `revise`, `reject`), the
   reason, and the computation or source. A reviewer's mistake is recorded
   and the item continues; a wrong key or unclear wording makes a new
   version that goes back to two fresh blind reviews.
4. The adjudicator never adjudicates an item they reviewed, and the owner
   never adjudicates an item they wrote.
5. If the adjudicator cannot settle it, the item is rejected with reason
   "unresolved" and leaves the set.
6. The rate of adjudications per reviewer is reported to the owner
   (counts only). A reviewer whose blind answers disagree with adjudicated
   keys often is re-calibrated before the next packet.

## 5. Subject-wise workload

All figures are **estimates** until the calibration round measures real
minutes per item. Sample sizes come from the provisional gates
(`docs/PHASE1_APPROVAL.md` §2), using exact one-sided binomial bounds at
95 % confidence:

- EIE-03, wrong among answered ≤ 1 %: at least 299 answered items with 0
  wrong (473 with 1 wrong, 628 with 2).
- EIE-04, false alarms ≤ 2 %: at least 149 correct graphs with 0 false
  alarms (236 with 1).
- EIE-05, acceptance ≥ 90 %: at least 29 explanations with 0 not accepted
  (revise or reject), 46 with 1, 61 with 2, 76 with 3, 89 with 4, 103 with
  5. Here n counts explanations, each settled by both reviewers and
  adjudication, because two ratings of the same explanation are not
  independent trials.
- EIE-06, Spearman ≥ 0.6: per `docs/phase1/EIE-06_RANKING_DESIGN.md`, a set
  names one track and holds 40–60 items; each item is in about 8 pairs, so
  a set has about 4n pairs (about 200 per track), each judged by two
  judges.

### 5.1 First round

| Work | Physics | Chemistry | Mathematics | Biology | Per item, per reviewer (estimate) |
|---|---|---|---|---|---|
| Knowledge Layer entries (current EIE drafts; constants and atomic weights wait for a rights decision on their sources) | ~32 (25 formulas, 4 sub-concepts, 3 misconceptions) | ~9 (6 formulas, 2 sub-concepts, 1 misconception) | ~5 | 17 fact cards | 2–10 min |
| EIE-03/04 held-out set (sized for about 300 answered items at the measured answer rate of about half; more if the gate is read per track) | ~300 | ~200 | ~100 | — | 8–15 min |
| EIE-01 parse blind set (40 items per track) | ~40 | ~40 | ~40 | ~40 | 3–5 min |
| EIE-02 placement blind set v4 | shares the EIE-01 items | | | | +1–2 min |
| EIE-01 convention rulings (14 questions) | with mathematics | | lead | | one session |

Each item is done by both reviewers of its subject. Rough first-round time
per reviewer, from the per-item ranges above: physics about 45–85 hours,
chemistry about 30–55, mathematics about 16–32, biology about 3–8. This is
a large volunteer commitment; the owner may start with the Knowledge Layer
entries and a smaller pilot of the held-out set, accepting that a pilot
cannot show the 1 % gate.
Adjudication is expected on 10–20 % of items.

### 5.2 Second round

EIE-05 explanation ratings (about 100 explanations, 3–5 minutes each) and
EIE-06 pairwise judgements (about 200 pairs per track, about 1 minute each,
by two judges). The EIE-06 design needs multi-step items the engine solves;
the solver cannot produce them yet (all profiled dev items are
single-formula), so the EIE-06 round cannot be assembled until it can.

### 5.3 Pace

Volunteers' time is the constraint. The plan works in small packets
(20–40 items), so a reviewer can stop after any packet. The owner decides
the order; the recommended order is Knowledge Layer entries first (they
unlock the solution bank and every later gate), then the EIE-03/04
held-out set.

## 6. Blind sets

- A blind set is written by someone other than the engine's author, and
  its items are never seen by the engine's author before the single run.
- Items for a release gate are reviewed by two appointed humans and
  adjudicated; agent labels never count (`PHASE1_APPROVAL.md` §2).
- Benchmark items stay in the owner's private repository. Proposed: new
  human-reviewed engine blind sets live there too, and the owner runs the
  frozen engine against a local copy with `EIE_BLIND_EVAL=1`, sharing
  aggregates only. Earlier agent-written blind and held-out sets are
  committed under `eval/engine/`; they are kept out of engineering reads by
  convention and agent instructions only (a read-blocking hook is an open
  follow-up), and they are spent.
- Spent sets are listed in `docs/phase1/` reports and never reused for
  tuning.
- Reviewers follow `BLIND_REVIEW_INSTRUCTIONS.md`.

## 7. Records and privacy

- In git: pseudonymous reviewer ids, review outcomes bound to versions,
  agreement paths and SHA-256, aggregate results.
- Never in git: reviewer names, contact details, qualifications evidence,
  signed agreements, blind items or keys.
- Reviewers' personal data is handled under the DPDP Act 2023: collected
  only for appointment, kept by the owner, deleted on request after the
  reviewer's last review is closed.
