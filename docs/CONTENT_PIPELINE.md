# Content Pipeline & Human Review System

Status: **Planned** (Phase 0). Implemented in Phase 3 (pipeline and
provenance tables), Phase 4 (question review), and Phase 11 (full admin
dashboard). Requirements are in `PRODUCT_SPECIFICATION.md` §4.10.

The rule this document enforces: **nothing reaches a student as approved
content unless its rights are cleared, it is mapped to the curriculum, it
passed automated validation, and a qualified human approved it.** AI-
generated content is never published without that, and is never labelled
as an official examination question.

## 0. Initial content strategy (owner decision, 2026-11-27)

In order of priority:
1. **Owner-authored** questions and explanations.
2. **AI-generated** questions, only after independent validation (§3) and
   two independent human approvals (§4.4).
3. **Official syllabus documents** with source references (URL,
   publisher, retrieval date, file hash), used for curriculum mapping.
4. **Official previous examination papers**, only after rights
   verification (§1).
5. **Licensed content** where it is commercially viable.

**NCERT textbooks and all other third-party material are never assumed to
be freely reusable for a commercial product.** Using any of it (as content,
as retrieval material, or for training) needs a recorded rights decision
from the rights manager, and a lawyer's confirmation where the terms are
unclear. Free availability online is not permission.

**Staffing is not an engineering dependency.** The owner recruits and
staffs reviewers separately. Engineering builds the full review
infrastructure (roles, independent approval, revision history, audit
trail) on the normal schedule; it does not wait for reviewers. Without
reviewers, content simply stays unpublished, which the system already
handles.

## 1. Content origin classes

Every content item (question, explanation, learning material, knowledge
document) has exactly one `origin`. It is set at intake and **can never
change**. An edit by a human does not change the origin; it sets
`human_edited = true`.

| Origin | What it is | Rights requirement before use | Student-facing label |
|---|---|---|---|
| `official_exam` | Question from a past official paper (CBSE board, NTA JEE Main / NEET, JEE Advanced) | Written legal check of the conducting body's reuse terms, recorded in `licences`. Without it the item stays in `rights_pending` and is unusable. | "JEE Main 2024, Shift 1" (exact reference) |
| `licensed` | Content from a publisher or author under contract | Signed licence on file with scope (display, derivative works, AI retrieval, AI training), territory, start and expiry dates | Publisher credit as the licence requires |
| `owner_authored` | Written by EIE staff or contracted authors | Contributor agreement assigning or licensing rights to EIE; originality declaration | "EIE original" |
| `ai_generated` | Drafted by a model, with or without later human edits | No third-party rights, but the generation record (model, prompt version, inputs, date) is stored. Requires the full validation pipeline and two-reviewer approval (§5). | "EIE practice question" (never "official", never with an exam/year reference) |

Official syllabi and exam bulletins are **source documents**, not
content items. They are stored with URL, publisher, retrieval date and a
file hash, and are used for curriculum mapping, not shown as questions.

Rules:
- `official_exam_ref` may be set only when `origin = 'official_exam'`
  (database CHECK constraint).
- A paraphrase of an official question is `owner_authored` or
  `ai_generated` and may say "based on a JEE Main pattern", never
  "JEE Main 2024".
- Licensed content whose licence has expired or been withdrawn is retired
  automatically by a daily job and removed from retrieval.
- Content is never used for model fine-tuning unless its licence explicitly
  allows AI training (`licences.allows_training = true`) or it is
  `owner_authored` under an agreement that allows it.

## 2. Pipeline

```
 ① Acquisition ─► ② Source verification ─► ③ Curriculum mapping ─► ④ Automated validation
                         │ rights not cleared       │ unmapped               │ fail
                         ▼                          ▼                        ▼
                   rights_pending              needs_mapping           validation_failed
                                                                             │
 ⑦ Publication ◄─ ⑥ Approval ◄─────────── ⑤ Human review ◄──────────────────┘ (after fix)
       │              │ reject                 │ changes requested
       ▼              ▼                        ▼
   published       rejected               changes_requested ─► back to ④
       │
       ▼
 ⑧ Post-publication monitoring ─► reopened / retired
```

| Stage | What happens | Gate to advance | Who |
|---|---|---|---|
| ① Acquisition | Intake record created; file stored in a private Storage bucket; `content_hash` computed; origin set. Bulk import via CSV/YAML/JSON with a schema, never direct DB edits. | Valid schema, origin set | Contributor, content admin |
| ② Source verification | Identify the source; attach licence or contributor agreement; record scope and expiry; for `official_exam` verify the paper, year and shift against the official document. | `rights_status = 'cleared'` | Rights manager |
| ③ Curriculum mapping | Map to track(s), syllabus version, chapter, topic, concept(s); set per-track difficulty. An AI classifier may suggest mappings; a human confirms them. | At least one confirmed concept and track mapping in a current syllabus version | Contributor proposes, reviewer confirms in ⑤ |
| ④ Automated validation | See §3. Produces a validation report attached to the version. | All blocking checks pass | System |
| ⑤ Human review | Checklist review (§4.3), including a blind solve (PROPOSED, NOT APPROVED). | Reviewer decision "approve" with all checklist items passed | Reviewer |
| ⑥ Approval | Second approval where required (§5). The approver cannot be the author or the first reviewer. | Required approvals recorded | Senior reviewer |
| ⑦ Publication | The approved version becomes the published version; it is indexed for retrieval and becomes eligible for practice and exams. | Approval complete and licence still valid | Content admin (or automatic on approval, configurable per origin) |
| ⑧ Monitoring | Student "report a problem" button; automatic flags from response statistics (§3.2). | A flag reopens the item into ⑤; a confirmed fault retires the version | System, reviewers |

## 3. Automated validation

### 3.1 Checks before human review

| Check | Blocking? | Method |
|---|---|---|
| Schema and completeness | Yes | Required fields per question type; options count; answer key present |
| Rendering | Yes | Markdown and LaTeX compile; images exist and have alt text |
| Answer-key consistency | Yes | MCQ-single has exactly one correct option; numeric answers fit the track's answer format (e.g. integer type) |
| Computational verification | Yes for maths/physics/chemistry numericals | Verifier worker (SymPy, numeric, units; tooling per ADR-008, PROPOSED) re-derives the answer from a machine-readable solution |
| Independent re-solve | Yes for `ai_generated`; advisory for others | A second model, with a different prompt and without the key, solves the question; it must match the key |
| Ambiguity | Advisory | Re-solve with several samples; disagreement among samples flags possible ambiguity |
| Exact duplicate | Yes | `content_hash` of the normalised stem and options |
| Near duplicate | Advisory (shown to the reviewer) | Embedding similarity against the bank; top 5 neighbours with scores |
| Syllabus relevance | Yes | Mapped concept must be in the current syllabus version of each mapped track |
| Copyright similarity | Advisory, blocking above threshold | Similarity against licensed and official corpora, so that unlicensed copying is caught |
| Safety and tone | Yes | Moderation check on text |

### 3.2 Checks after publication

Once an item has at least 100 responses: flag it if its discrimination
index is negative (strong students miss it more often than weak ones),
if one distractor is chosen more often than the key by top-quartile
students, or if its observed difficulty differs from its label by more
than one level. Flagged items go back to ⑤.

## 4. Human review system

### 4.1 Roles

| Role | Can | Cannot |
|---|---|---|
| `contributor` | Create and edit drafts; submit for review | Review or approve anything; see other contributors' unsubmitted drafts |
| `reviewer` | Review items in assigned subjects and tracks; request changes; approve (first approval); confirm mappings | Review own items; publish; change rights |
| `senior_reviewer` | Everything a reviewer can; second approval; resolve reviewer disagreements; retire published items | Approve own items or items they reviewed first |
| `rights_manager` | Manage licences, contributor agreements and rights status | Approve educational content |
| `content_admin` | Manage curriculum, queues, assignments, publication, imports | Bypass required approvals |
| `super_admin` | Manage roles | Edit content without leaving an audit trail (nothing can) |

Reviewer qualifications (subject, tracks, level) are stored with the role
assignment, so the queue only offers an item to people qualified for it.
Admin and reviewer accounts must use MFA.

### 4.2 Workflow states

`draft → submitted → validating → (validation_failed | in_review) →
(changes_requested | reviewed) → approved → published → (reopened | retired)`,
plus `rejected` as a terminal state. Every transition is a row in
`review_decisions` and an entry in `audit_log`.

### 4.3 Review checklist

The reviewer screen shows the item, its validation report, its nearest
duplicates and its proposed mappings. The reviewer completes each part:

(The checklist structure covers the approved review areas; the blind-solve
method in item 1 is **PROPOSED, NOT APPROVED**.)

**EIE-Bench is separate.** Benchmark items never enter the app's question
bank and do not go through this pipeline. EIE-Bench uses its own workflow
(`docs/eval/REVIEW_WORKFLOW.md`): owner decision B12 (2026-12-01) adopts two
independent blind reviewers and an independent adjudicator for EIE-Bench
only, using this checklist's questions. This pipeline is unchanged.

1. **Blind solve (answer verification).** The reviewer solves the
   question before the key is revealed. A mismatch blocks approval until
   it is resolved (wrong key, ambiguous question, or reviewer error, each
   recorded).
2. **Question review.** Wording is clear and unambiguous; there is exactly
   one defensible answer; the data is sufficient; units and notation follow
   the track's conventions; it is free of bias and of copyrighted text.
3. **Answer verification.** The key matches the blind solve and the
   verifier output; numeric tolerance is appropriate.
4. **Explanation review.** Each explanation is correct, has no skipped
   steps, suits the track and level, and uses only in-syllabus methods (or
   says clearly when it uses an alternative).
5. **Duplicate decision.** Mark it unique, an acceptable variant, or a
   duplicate (reject and link to the original).
6. **Curriculum mapping verification.** Confirm or correct track, syllabus
   version, chapter, topic, concepts and per-track difficulty.
7. **Decision.** Approve, request changes, or reject, with a reason code
   (`wrong_key`, `ambiguous`, `out_of_syllabus`, `duplicate`,
   `rights_issue`, `poor_explanation`, `formatting`, `other`) and a note.

### 4.4 Approval rules

**APPROVED (owner, 2026-11-27):** AI-generated questions need **two
independent approvals** before publication — by two different people,
neither of them the author. Reviewer roles, independent approval,
revision history and audit trails are approved infrastructure.

Everything else in this table is **PROPOSED, NOT APPROVED**:

| Origin | Approvals needed before publication | Status |
|---|---|---|
| `ai_generated` | 2 independent approvals | **APPROVED** |
| `ai_generated` | …of which the second is by a senior reviewer, and both include blind solves | PROPOSED, NOT APPROVED |
| `official_exam` | 1 reviewer + rights cleared; the key must match the official answer key document | PROPOSED, NOT APPROVED |
| `licensed` | 1 reviewer | PROPOSED, NOT APPROVED |
| `owner_authored` | 1 reviewer (2 during the first 3 months, while reviewer quality is calibrated) | PROPOSED, NOT APPROVED |
| Any edit to published content | Same as its origin; the edit creates a new version and the old one stays published until the new one is approved | PROPOSED, NOT APPROVED |

### 4.5 Revision history

- Content is versioned. Every save of a submitted item creates an
  immutable row in `content_versions` (full snapshot as JSON, author,
  timestamp, change note).
- Exams freeze the version they used (`attempt_questions.question_version`),
  so a later correction never changes a historical result silently. If a
  published key was wrong, a re-score job runs on affected attempts and the
  change is recorded and shown to students.
- Diffs between versions are shown in the review screen.

### 4.6 Audit log

Append-only `audit_log` (**APPROVED**: audit trail; no UPDATE or DELETE
privilege for any application role). PROPOSED, NOT APPROVED: each row
stores a hash of the previous row so tampering is detectable. Logged events: every state transition, assignment, review
decision, publication, retirement, mapping change, licence change, role
change, bulk import and data export, with actor, timestamp, entity,
before/after and request ID.

### 4.7 Reviewer quality (PROPOSED, NOT APPROVED)

- Calibration items: known-faulty items seeded into queues at a low rate;
  missing them is tracked per reviewer.
- Inter-reviewer agreement on double-reviewed items is reported monthly.
- Reversal rate: approved items later retired for faults, per reviewer.
- Metrics are used for training and qualification, not shown to students.

### 4.8 Admin dashboard (Phase 11)

Review queues by subject, track and age; the item review screen (§4.3);
duplicate explorer; licence registry with expiry alerts; flagged-item
inbox; version history and diff view; audit log search; reviewer metrics.
A minimal version of the queue and review screen ships in Phase 4.

## 5. Database objects added by this design

See `DATABASE_SCHEMA.md` §4: `licences`, `contributor_agreements`,
`content_versions`, `review_tasks`, `review_decisions`,
`validation_reports`, `content_reports`, and the extended role set in
`user_roles`.
