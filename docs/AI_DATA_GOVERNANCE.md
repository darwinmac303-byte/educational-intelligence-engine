# EIE AI Data Governance Policy

Status: **PROPOSED, NOT APPROVED.** Written 2026-12-02 at the owner's
request. Nothing here is a legal conclusion: every point marked
**[LEGAL REVIEW]** is a question for a qualified Indian lawyer (CA-2
opinion) and stays open until that advice is received and the owner
decides. Where this policy and a signed agreement differ, the agreement
governs that content.

The technical enforcement is in `CONTENT_PIPELINE.md` §6 (content) and
`SECURITY.md` (student data). This document says what is allowed; those
say how it is enforced.

## 1. Principles

1. **Nothing is permitted by default.** Every use of every piece of
   content is granted explicitly, per source, by a recorded licence or
   decision.
2. **AI uses are separate permissions.** Permission for one never implies
   another (§2).
3. **Ownership is not consent to AI processing.** Owning content, or
   holding a licence to display it, never by itself permits sending it to
   an external AI provider or training a model on it (§3).
4. **Student data is not content.** It is personal data under the DPDP
   Act 2023 and is governed by §5, never by a content licence.
5. **Every grant is traceable** to a dated decision by a named person, and
   can be withdrawn.

## 2. The five AI-relevant uses

| Use (registry name) | What it means | Example | Leaves EIE's infrastructure? |
|---|---|---|---|
| Internal processing (`store`) | Keep a private copy; extract text, OCR, classify, index locally | Extracting chapters from a licensed PDF | No |
| AI retrieval (`ai_retrieval`) | EIE's retrieval may return the text as context for an answer | Tutor cites a passage from an owner-authored note | Only if the model is hosted (then also needs the next row) |
| Third-party model inference (`third_party_ai_processing`) | The text may be sent to an external AI provider's model, which processes it to produce an output | Sending a retrieved passage to a hosted model API | **Yes** |
| AI evaluation (`model_evaluation`) | The text may be used to measure a model's quality (EIE-Bench) | Scoring a model's answers on owner-authored items | Only if the model under test is hosted |
| Model training (`ai_training`) | The text may be used to train or fine-tune a model, i.e. change its weights | Fine-tuning on explanations | Depends where training runs; always needs its own grant |

Separate from these, `external_share` means giving or redistributing the
content itself to a third party (for example a partner). It is **not** the
same as AI inference and does not permit it.

Rules, enforced in the database and in offline tools:

- Retrieval, evaluation or training **through a model run by an external
  provider** needs that use AND `third_party_ai_processing`. Only a model
  run on EIE's own infrastructure avoids the second grant.
- `ai_training` and `third_party_ai_processing` can be granted only with
  `ai_decision_ref` citing the decision that allowed them (database
  constraint `licences_ai_uses_need_decision`; registry check).
- Restricted-tier content can never be sent to an external provider or
  used for training, whatever a licence row says (tier ceiling).

**[LEGAL REVIEW]** Whether a provider "processing" content for inference
is a reproduction or communication that the content licence must cover,
and whether a provider's no-training and zero-retention terms change that.

## 3. Content categories

### 3.1 Owner-authored content

Basis: owner decision CA-5 (2026-12-02), approved with conditions.
Registry licence `eie-owner-authored-v1`.

- Covers only content independently authored by the owner for EIE that
  incorporates no third-party copyrighted material.
- Granted today: internal processing, display, deriving questions, AI
  retrieval, AI evaluation.
- **Not granted: third-party model inference and model training.** CA-5
  confirms ownership; it does not decide whether owner content may be
  sent to an external AI provider or used for training. Each needs its own
  owner decision, recorded as a new licence with `ai_decision_ref`.
- Decision G-2 (hosted-model processing of owner content) is **pending**.
  The owner's long-term intention is to allow it, subject to data
  protection, retention and no-training restrictions on the provider, but
  the restrictive default stays until the owner explicitly approves this
  policy. Nothing enables it automatically.
- Consequence today: retrieval and evaluation of owner content may only
  use a self-hosted model. With hosted models only, the AI tutor cannot
  use owner content until the owner grants `third_party_ai_processing`.
  This is a deliberate gap for the owner to close, not an oversight.

### 3.2 Commissioned content

- Needs a written ownership or licence agreement with each author before
  any use (CA-5). Recorded as a `contributor_agreement` licence with the
  agreement's private-store path and SHA-256.
- The agreement must state separately whether EIE may: send the work to
  external AI providers for inference; use it for AI evaluation; use it
  for model training. Silence means no.
- **[LEGAL REVIEW]** Template wording for assignment versus licence,
  moral rights under Copyright Act s.57, and AI-use clauses.

### 3.3 Licensed third-party content

- Permitted uses are exactly those the agreement lists, within the
  source's tier ceiling, for its territory and term. Nothing is inferred
  from a licence's spirit or from industry practice.
- An open licence never implies AI training or third-party model
  inference (registry check). OpenStax titles are an example: all eight
  checked titles state CC BY-NC-SA 4.0 and expressly restrict LLM
  training and ingestion into generative AI offerings without written
  permission (`CONTENT_ACQUISITION.md` §1.1).
- Expiry or withdrawal takes effect at once: exports re-check the current
  registry, and `retire_questions_without_rights()` retires affected
  questions.
- **[LEGAL REVIEW]** Whether derived questions survive licence expiry.

### 3.4 Official exam content (CBSE, NTA, JEE Advanced)

- Permits nothing until the CA-2 legal opinion is received and the owner
  records a decision. Never used for training (tier ceiling).
- **[LEGAL REVIEW]** All uses (CA-2 questions Q1–Q8 in the drafts file).

## 4. External AI provider processing

Before any content or student data is sent to an external AI provider,
the owner approves the provider (CLAUDE.md §6; no paid API without
approval) and the following are recorded in `DECISIONS.md`:

1. The provider's terms on training: the provider must not train on EIE
   inputs or outputs (opt-out confirmed in writing or in the API terms).
2. Retention by the provider and where data is processed (country).
3. Whether a data-processing agreement is in place.
4. Which content sources have `third_party_ai_processing` granted.

What is sent is minimised: no student names, emails, phone numbers or
account identifiers in prompts (`SECURITY.md` §7); only the content the
request needs.

**[LEGAL REVIEW]** Cross-border transfer under the DPDP Act and any
government notification restricting transfer; whether provider terms
amount to a processor contract.

## 5. Student-generated data

Covers answers, attempts, tutor conversations, uploaded work and derived
analytics.

- Personal data under the DPDP Act 2023. Many students are under 18:
  verifiable parental consent before processing; no tracking, behavioural
  monitoring or targeted ads directed at children (`SECURITY.md` §7).
- Used only to provide the service the student signed up for (practice,
  analytics, tutoring). RLS restricts each student to their own rows.
- **Never used to train any model, and never sent for third-party model
  training**, unless all of: a separate, specific, opt-in consent (by a
  parent or guardian for minors); owner approval; legal sign-off; and
  de-identification first. None exists today.
- Tutor conversations may be sent to an approved external provider for
  inference only, to answer the student, with identifiers removed (§4).
- No real student data is used in development, testing or evaluation.
- **[LEGAL REVIEW]** Consent wording, age verification method, whether
  de-identified data is still personal data, and the right to withdraw
  consent from data already used.

## 6. Retention and deletion

All periods are **PROPOSED, NOT APPROVED** and need legal review.

| Data | Proposed retention | Deletion |
|---|---|---|
| Source documents and extracted segments | While a licence permits `store` | Deleted when the last such licence expires or is withdrawn, unless the agreement allows keeping an archival copy |
| Licences and rights decisions | Permanent (audit record) | Never deleted; status changes instead |
| Owner-authored and commissioned content | Permanent while EIE operates | On the owner's instruction, or as the agreement requires |
| AI tutor conversations | 12 months (`SECURITY.md` §7) | Earlier if the student deletes them |
| Student accounts | Reviewed after 3 years inactive | Self-service deletion; documented exceptions only |
| Data at an external AI provider | Provider's zero or minimum retention | As the provider's terms allow; recorded in §4 |
| Model weights trained on any content | Not applicable today (no training) | **[LEGAL REVIEW]** whether withdrawal of a licence or consent requires retraining or deletion |

## 7. Model training permissions

- No model is trained or fine-tuned by EIE today, and no GPU is used
  (CLAUDE.md §6).
- Training on any source requires: the tier allows it; a licence lists
  `ai_training` with `ai_decision_ref`; if training runs at a provider,
  also `third_party_ai_processing`; owner approval of the training run
  and its cost.
- Restricted, official and synthetic content is never training data
  (tier ceilings). Student data: §5.
- Every training set is produced by `content:export --use ai_training`,
  which re-checks rights and records the source of every row.

## 8. Decisions this policy needs from the owner

| # | Decision | Default until decided |
|---|---|---|
| G-1 | Approve this policy | Proposed; enforcement already applies the stricter reading |
| G-2 | Grant `third_party_ai_processing` for owner-authored content (and to which providers) | **PENDING** (owner, 2026-12-02). Not granted; owner content only reaches self-hosted models. Owner's stated long-term intention: allow EIE-owned original content to be processed by hosted AI models, subject to data protection, retention and model-training restrictions. Not to be enabled automatically; only after the owner explicitly approves this policy |
| G-3 | Grant `ai_training` for owner-authored content | Not granted |
| G-4 | Retention periods in §6 | Proposed only |
| G-5 | Include AI data questions (§2, §4, §5, §6) in the CA-2 legal opinion scope | Listed in the drafts file as optional questions |
