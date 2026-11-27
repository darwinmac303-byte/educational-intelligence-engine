# AI Architecture — EIE Intelligence Engine

Status: **Planned** (Phase 0). No model has been selected, called,
downloaded or trained. Model names below are *candidates to evaluate*, not
decisions. Exact model versions and prices change often and will be pinned
from the providers' official pages at the start of Phase 5.

## 1. Thesis

Educational accuracy comes from the system, not from one model:

```
quality = curated, traceable knowledge
        + retrieval that finds the right material for the right track
        + track-aware prompting and workflows
        + computational verification for numbers and algebra
        + evaluation that measures all of the above
        + (later, only if evaluation shows a gap) fine-tuning
```

Fine-tuning is the last lever, not the first.

## 2. Components

```
              ┌──────────────────── src/server/ai ─────────────────────┐
student ─►    │ 1 Intake & safety   (moderation, PII scrub, rate limit)│
question      │ 2 Classifier        (track, subject, chapter, concept, │
              │                      intent: explain/solve/why-wrong…) │
              │ 3 Retriever         (hybrid: pgvector + FTS + filters, │
              │                      rerank)                           │
              │ 4 Context builder   (chunks, worked examples, student  │
              │                      level, track rules)               │
              │ 5 Router → Model    (small model for easy, strong      │
              │                      reasoning model for hard)         │
              │ 6 Verifier          (SymPy/numeric check, unit check,  │
              │                      answer-key match, self-consistency)│
              │ 7 Composer          (explanation + citations +         │
              │                      confidence class)                 │
              │ 8 Cache & metering  (response cache, ai_usage)         │
              └────────────────────────────────────────────────────────┘
```

All provider calls go through one gateway interface
(`generate`, `stream`, `embed`, `rerank`) so models can be swapped and A/B
tested without touching product code.

## 3. Foundation model evaluation (Phase 5)

### 3.1 Candidate pool

| Category | Candidates | Why consider |
|---|---|---|
| Hosted frontier reasoning | Anthropic Claude (Opus / Sonnet tiers), OpenAI reasoning models, Google Gemini Pro tier | Strongest multi-step math/science reasoning and explanation quality |
| Hosted low-cost | Claude Haiku tier, Gemini Flash tier, OpenAI mini tier | Routing target for classification, simple explanations, follow-ups |
| Open-weight (hosted via API providers or self-hosted later) | Qwen family (incl. math-specialised variants), DeepSeek reasoning/chat models, Llama, Mistral, OpenAI open-weight models | Deployment flexibility, data control, fine-tuning option, cost at scale |

Data-privacy note: for any provider, confirm (a) no training on our API
data, (b) data-retention terms, (c) processing region. Student data from
minors makes this a hard gate, not a preference.

### 3.2 Evaluation set (built in Phase 5, before any model is chosen)

- ~600 items to start, stratified: 4 tracks × 4 subjects (CBSE also Maths
  only, NEET has no Maths) × difficulty × question type.
- Sources: owner-authored items, items we have rights to, and official past
  papers only after a rights check. Each item has a verified answer and a
  reference explanation.
- Held-out split never used in prompts or fine-tuning, to prevent leakage.

### 3.3 Metrics

| Metric | How |
|---|---|
| Final-answer accuracy | Exact/option match; numeric within tolerance |
| Reasoning validity | Rubric graded by reviewer on a sample; LLM-judge only after it is calibrated against human grades |
| Explanation quality | Rubric: correctness, clarity, level-appropriateness, track alignment |
| Instruction following | Format, "simpler", "alternative method" requests honoured |
| Hallucination rate | Claims not supported by retrieved sources |
| Latency | p50/p95 time to first token and total |
| Cost | ₹ per 1,000 tutor answers at measured token counts |
| Context window | Fits our max context with margin |
| Privacy & deployment | Pass/fail gate |

Decision rule: choose the cheapest model (or route) that meets accuracy
and quality thresholds per track/subject, not the top benchmark scorer.

## 4. Tutor workflow (RAG)

1. **Understand** — classify intent and extract the question; detect
   whether it is a known bank question (hash/embedding match → use the
   verified solution as primary context).
2. **Identify track** — from the student's active track, overridable by the
   question content.
3. **Identify subject/topic/concept** — small-model classifier constrained to
   our curriculum IDs (structured output), with confidence; low confidence →
   broaden retrieval rather than guess.
4. **Retrieve** — hybrid search over `knowledge_chunks`:
   metadata filter (track, subject, chapter, `review_status='approved'`) →
   vector top-k (pgvector HNSW) ∪ keyword top-k (Postgres FTS + trigram) →
   reciprocal-rank fusion → rerank top ~30 → keep ~6–8.
5. **Retrieve examples** — 1–2 approved worked examples on the same concept.
6. **Build context** — system rules (track conventions, notation, level),
   retrieved material with IDs, student's level, conversation summary.
7. **Generate** — routed model; structured output with `final_answer`,
   `steps[]`, `citations[]`.
8. **Validate** — see §5.
9. **Return** — explanation, cited sources, and a confidence class:
   - `verified` — matches an approved answer key or approved source,
   - `computed` — checked by the verifier,
   - `unverified` — generated and not checked (shown with a visible notice).

### 4.1 Chunking

Structure-aware, not fixed-size: chunk by concept / definition / formula /
worked example, keeping LaTeX blocks and tables intact; target 200–500
tokens; each chunk carries track/subject/chapter/topic/concept metadata and
source reference. Re-embedding happens only when `content_hash` changes.

### 4.2 Embeddings

Candidates: hosted (OpenAI text-embedding-3 small/large, Google Gemini
embeddings, Voyage, Cohere multilingual) and open (BGE-M3, multilingual-E5).
Multilingual support matters because Hindi and Hinglish queries are
expected. Selected in Phase 5 by retrieval recall@k on our own query set.

### 4.3 Retrieval evaluation

Gold set of student-style queries → expected chunk IDs. Metrics: recall@5,
recall@20, MRR, nDCG, and filtered-track precision (does a NEET query ever
return JEE-Advanced-only material?). Run on every change to chunking,
embedding or ranking.

## 5. Educational reasoning & verification

| Subject | Workflow |
|---|---|
| Mathematics | Model produces a solution **and** a machine-checkable form (SymPy expression / equation / numeric value). Sandbox evaluates; mismatch → regenerate once with feedback → else mark `unverified`. |
| Physics | Same, plus dimensional/unit analysis (Pint-style) and sanity bounds (e.g. speed < c). Standard constants from one approved table. |
| Chemistry | Stoichiometry and equilibrium via numeric checks; balancing via linear algebra; reaction facts must be retrieved, not generated. |
| Biology | Mostly factual: answers must be grounded in retrieved approved material with citations; no citation → `unverified`. NCERT-alignment matters for NEET. |

The verifier runs in an isolated Python worker (no network, CPU/time
limits). It never executes code supplied by students. Self-consistency
(sampling k answers) is used only for hard questions because it multiplies
cost.

## 6. Question generation (Phase 6+)

Pipeline: spec (track, concept, type, difficulty) → generate → **validate**
→ human review → approved bank.

Validation checks:
1. Correctness — independent re-solve by a second model/prompt + verifier;
   both must agree with the stated key.
2. Unambiguity — exactly one correct option (MCQ-single); distractors are
   plausibly wrong.
3. Answer validity — numeric answers within the format the track allows
   (e.g. integer type).
4. Difficulty — initial label from rubric; later calibrated from real
   student data (item response theory once data exists).
5. Curriculum relevance — concept must be in the track's current syllabus
   map.
6. Duplicates — `content_hash` + embedding similarity against bank.

Generated questions carry `origin='generated'` permanently and are never
presented as official exam questions.

## 7. Fine-tuning strategy (Phase 6+ decision, not a commitment)

Only after the RAG baseline is measured. Candidate uses where fine-tuning
tends to help more than prompting: consistent explanation style and level,
reliable structured output, a cheaper small model that matches a large one
on a narrow task (distillation). Approach: LoRA/QLoRA on an open-weight
model, small rented GPU for hours, not always-on. Requires: rights-cleared
dataset, held-out eval, a cost estimate and owner approval. Preference
optimisation (e.g. DPO) only with real reviewer preference data. Training
from scratch is out of scope.

## 8. Weakness detection (statistics, not vibes)

- Mastery per concept is estimated with a Bayesian beta-binomial model
  (prior from track/difficulty average), reported with a credible
  interval. Later upgraded to IRT-based ability once enough data exists.
- A chapter is only called "weak" when: ≥ 15 attempted questions across
  ≥ 3 sessions *and* the upper bound of its interval is below the student's
  overall mean. Thresholds are configurable and will be tuned.
- Below threshold, the dashboard says "Need more practice data" and
  recommends diagnostic questions instead of naming a weakness.
- Difficulty is accounted for, so a student is not marked weak for missing
  hard questions.

## 9. Cost controls

Model routing (small model first where safe), response cache for repeated
bank questions, embedding cache keyed by content hash, max-token caps per
request, per-user daily AI quotas, prompt caching where the provider
supports it, and `ai_usage` metering from the first call.

## 10. Safety

Moderation on input/output; refuse non-academic harmful requests; age-
appropriate tone; no collection of PII in chat; prompt-injection defence by
treating retrieved content as data, never instructions; academic-integrity
policy (the tutor teaches, it does not help cheat on live external exams).
