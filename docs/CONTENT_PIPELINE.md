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

### 0.1 Sourcing priority and ownership (owner decisions CA-1 and CA-5, 2026-12-02)

**APPROVED (CA-1):** sourcing priority is (1) original content authored by
the owner or commissioned for EIE, with documented rights; (2) official
CBSE, NTA (JEE Main, NEET) and JEE Advanced papers, only after legal
review confirms the permitted uses; (3) third-party content obtained
through explicit licensing agreements. Intellectual property rights are
never compromised for content volume.

**APPROVED WITH CONDITIONS (CA-5):** the owner owns original content
independently authored by the owner for EIE, provided it incorporates no
third-party copyrighted material. Consequences, enforced as follows:
- The registry licence `eie-owner-authored-v1` is active for store,
  display, derive_questions, ai_retrieval and model_evaluation. AI
  training and third-party AI processing are not granted: ownership never
  grants them by itself (`AI_DATA_GOVERNANCE.md` §3). Until the owner
  decides, retrieval and evaluation of owner content run only on a
  self-hosted model.
- An owner-authored item that quotes or adapts third-party material is
  not covered; it must cite that material's own source and licence, or be
  rewritten.
- Commissioned content needs a written ownership or licensing agreement
  with each author, recorded as a `contributor_agreement` licence with its
  evidence path and SHA-256 (the registry check rejects an agreement
  without them). Until then commissioned items permit nothing.
- Every item keeps its provenance and ownership record: origin, author
  (`created_by`), source and licence, and for derived items the segment it
  came from (`derived_from_segment_id`).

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

Until the in-app review system exists, Knowledge Layer entries and engine
evaluation sets are reviewed offline with the review store
(`docs/reviewers/INFRASTRUCTURE.md`), which applies the same checklist,
two-reviewer and adjudication rules.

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

## 6. Knowledge infrastructure (Implemented 2026-12-02; ADR-026 Proposed)

How third-party and internal material enters EIE, and how the system stops
content without rights from reaching students, retrieval or training.
Acquisition strategy and publisher research: `CONTENT_ACQUISITION.md`.

### 6.1 Source registry

`content/registry/sources.yaml` lists every work EIE holds, plans to hold,
or has refused: publisher, authors, title, edition, year, ISBN (check digit
verified), URL, subjects, tracks, classes, optional table of contents,
`metadata_verified`, and its licences. `content/registry/publishers.yaml`
records publisher-level licensing status (no content). `npm run
content:check` validates both in CI. The database mirrors the registry in
`public.sources` (new columns) and `public.licences`, synced by
`syncRegistry` (rights managers only).

### 6.2 Tiers and uses

Each source has one **tier** (set only by a rights manager):

| Tier | Meaning | Most a licence can grant |
|---|---|---|
| `open` | Openly licensed for commercial use | every use |
| `official_public` | Official public documents | every use except AI training |
| `licensed` | Under a signed agreement | every use |
| `restricted` | Rights unclear, non-commercial, or reference only | `store`, `model_evaluation` |
| `internal` | Owner-authored or contributor content | every use |
| `synthetic` | Generated test material | every use except AI training and external sharing |

Uses, each granted separately by a licence:

| Use | Means | Kind |
|---|---|---|
| `store` | Keep a private copy, extract, index locally | Internal processing |
| `display` | Show to students as published content | Publication |
| `derive_questions` | Write new questions or explanations from it | Derivation |
| `ai_retrieval` | EIE's retrieval may return it as context for an answer | AI retrieval |
| `third_party_ai_processing` | It may be sent to an external AI provider's model for inference | Third-party model inference |
| `model_evaluation` | It may be used to evaluate a model (offline) | AI evaluation |
| `ai_training` | It may be used to train or fine-tune a model | Model training |
| `external_share` | It may be given or redistributed to a third party (not AI inference) | Redistribution |

Retrieval, evaluation and training through a model run by an external
provider need the use itself AND `third_party_ai_processing`; only a model
on EIE's own infrastructure avoids the second grant. `ai_training` and
`third_party_ai_processing` are never implied by ownership, an open
licence or any other grant: a licence lists them only with
`ai_decision_ref` citing the decision (database constraint and registry
check). Policy: `AI_DATA_GOVERNANCE.md`.

A source may also carry a `use_assessment`: one status per use (including
linking/citation and short quotation, which the system does not perform),
with its basis and whether it needs legal review. It is advisory and
grants nothing; the registry check rejects an open licence that grants a
use the assessment says needs separate permission, and an "unclear" use
must be marked for legal review. **A use is permitted only if the tier allows it AND an
active, in-date licence for the source lists it.** No licence means
nothing, not even storage. The rule is implemented once in SQL
(`public.source_permits`) and mirrored in TypeScript
(`src/server/content/policy.ts`); both are tested against the same table.

Registry checks: a non-commercial licence forces the `restricted` tier; a
no-derivatives licence cannot permit `derive_questions`; AI training is
never inferred, and neither is third-party AI processing (both need
`ai_decision_ref`);
agreements need their evidence path and SHA-256 (the document itself stays
in the private store); licence terms are immutable once decided (a change
is a new licence).

### 6.3 Gates (enforced in the database)

- A document can be stored only if its source permits `store`.
- A question can be derived from a segment only if the segment's source
  permits `derive_questions`; it can be published only if its source
  permits `display` (and the derivation is still permitted).
- `licensed` and `official_exam` questions must name their source.
- `retire_questions_without_rights()` retires published questions whose
  licence expired or was withdrawn (to be scheduled daily).
- `segments_for_use(use, max_rows, via_external_ai)` is the only read path for downstream systems
  (retrieval indexing, training exports, evaluation sets); it returns only
  segments whose source permits that use, with the attribution text the
  licence requires. `via_external_ai` defaults to true, so retrieval,
  evaluation and training rows also require `third_party_ai_processing`
  unless the caller runs the model itself. Students cannot read licences,
  documents or segments.
- Offline exports (`npm run content:export`) re-check the current
  registry, not the manifest's snapshot, and apply the same hosted-model
  rule (`--self-hosted-model` only when the model runs on EIE
  infrastructure).

### 6.4 Extraction pipeline

`npm run content:ingest -- --source <code> --file <pdf|txt|md>`:

1. Rights gate (`store`) before the file is read.
2. Text layer with Poppler `pdftotext`; pages with no text layer are
   rendered (`pdftoppm`, 300 dpi) and OCR'd with Tesseract, with mean word
   confidence recorded. Without Tesseract they are marked `needs_ocr`.
3. Normalisation: superscripts/subscripts kept as `^`/`_` (before Unicode
   normalisation, which would turn x² into x2), ligatures, hyphenation,
   running headers/footers and page numbers removed.
4. Structure: chapters (pattern or registry table of contents), numbered
   sections, exercise headings, numbered questions, worked examples,
   solutions, inline and stacked options, answer keys applied per chapter.
5. Formulas: equation spans found in text, converted to LaTeX and to the
   engine's expression syntax; parseable ones are marked `checkable`.
6. Classification: question type, heuristic difficulty, and chapter
   suggestions per track from the existing BM25 syllabus classifier
   (chapter-level text and per question). All are suggestions with their
   method recorded; a reviewer confirms mappings (§2 stage ③).
7. Output: a manifest (git-ignored `content/work/`) with document hash,
   tool versions, per-page method, and per-segment provenance (pages,
   rule, content hash). `loadManifest` stores it; the database re-checks
   rights.

Known limits: two-line fractions, matrices and diagrams cannot be
recovered from a text layer (an image-to-LaTeX model would be needed;
none is approved); two-column layouts depend on Poppler's reading order;
structure rules are tuned on synthetic layouts only and need per-publisher
tuning (via the registry table of contents) once real licensed material
exists. Accuracy on real books has **not** been measured: no licensed book
is available.

### 6.5 Adding a new source

1. Add the work to `content/registry/sources.yaml` with tier and licence
   (rights manager decision; evidence in the private store).
2. `npm run content:check`.
3. `npm run content:ingest -- --source <code> --file <path> --tracks ...`.
4. Review the manifest; load it with `loadManifest` (content admin).
5. Derive or import questions through the normal review workflow (§2).

### 6.6 Manually uploaded material (PF-4)

Staff upload files in Admin › Library (`docs/architecture/PLATFORM_ARCHITECTURE.md`
§5). The intake path reuses the gates above and adds none of its own
permissions:

1. Upload and classify (provenance class, kind, tracks, classes). Nothing is
   approved by uploading.
2. **Rights.** A rights manager links the upload to a registered source.
   The database accepts the link only when an active, in-date licence row on
   that source lists `store`; a synthetic-tier source does not count, because
   uploaded material is real material. Otherwise the upload stays
   `awaiting_rights`. No licence is created by this step.
3. **Extraction** (content admins only; rights managers do not record
   extractions). `segmentPages()` (the same pipeline as §6.4, without the
   registry rights check, which the database does instead) runs in the app
   with Poppler and **without OCR**; pages without a text layer are listed as
   needing OCR. Every attempt is an append-only `material_extraction_runs`
   row, including attempts the database refuses (for example more than 5000
   segments, or a file already stored by another route), which are recorded
   as failed with the reason. A host without Poppler records PDF runs as
   failed. A document is extracted once: a partly scanned PDF is stored
   without its scanned pages, and re-extraction with OCR needs the
   versioning that comes with review. Segment hashes are computed by the
   database. Trust assumption: the segment text is produced by the app
   server from the stored file; the database cannot check it against the
   file, so review (next slice) must compare segments with the stored file.
4. **Duplicates.** Exact duplicates (same content hash in another stored
   document) are counted and listed. Near duplicates are not checked yet.
5. Segments of an uploaded document are fixed (text, structure, chapter
   label and extracted metadata such as options and answers; only the
   chapter mapping can change) and are excluded from `segments_for_use()`
   and from deriving questions until the upload is `reviewed`.
6. **Review.** Reviewers (`uploads.review`) record approve or reject, with
   what they checked, against the **version hash** of the extracted
   document (every segment's order, kind, text hash and metadata); the
   Library shows each segment's full text, 100 per page. A decision can only
   be written by the signed-in reviewer through checks that apply to every
   writer (the service role has no insert path). Two approvals of the
   current version mark the upload `reviewed`; they count only from people
   other than the uploader, the person who recorded the extraction and the
   project owner's accounts (`private.owner_accounts`), and only while the
   reviewer still holds `uploads.review`. A rejection closes the upload. A
   trigger refuses `reviewed` (and any new upload not starting as
   `uploaded`) without them. Once review starts the chapter mapping is
   frozen too. Decisions are append-only and audited. **Caveat:** the owner
   exclusion works only once the owner's accounts are listed in
   `private.owner_accounts` (service role); none is listed yet, and the
   Library says so. `reviewed` makes segments available only for the uses
   their licence permits. It is **not** Knowledge Layer approval: nothing in
   this path writes to `knowledge_entries`, and promotion stays blocked on
   the owner's Knowledge Layer licence decision.

## 7. JEE short notes preview (2026-12-11, ADR-037 Proposed)

The AI-drafted JEE short notes (Final Review Draft v2) are split into chapter
PDFs in `content/study-notes/jee/` for a controlled student-site preview. They
are **not** published content and have not entered this pipeline's human
review: status `ai_draft_not_reviewed`, 0 of 2 approvals. Publishing them to
real students needs the two human approvals of the exact version (the
manifest's SHA-256 identifies it) and the owner's decision.
