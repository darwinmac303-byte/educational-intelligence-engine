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

## 3. Foundation model evaluation framework (Phase 5)

The goal is a decision we can defend with numbers: which model (or routing
mix) answers CBSE, JEE Main, JEE Advanced and NEET questions correctly,
explains them well, stays grounded, and does it fast and cheaply enough.
The same framework is reused after launch as a regression suite whenever a
model, prompt, retrieval setting or verifier changes.

**Harness (Phase 0.5-A, 2026-12-01).** The tool that runs this framework is
the offline harness in `eval/` (ADR-018, Proposed). How it works, the item
schema and the statistical methods are in `docs/eval/HARNESS.md`,
`docs/eval/ITEM_SCHEMA.md` and `docs/eval/STATISTICS.md`. It implements the
methods below but does not change any rule or threshold in this section;
the PROPOSED and OPEN items here stay as they are.

**EIE-Bench v1 foundations (Phase 0.5-B, 2026-12-02).** The benchmark's
structure, item schema v2, official syllabus maps, blueprints, private item
store, rights register, review workflow, splits and contamination controls
are in `docs/eval/BENCHMARK_SPEC.md` and the documents it links
(`ITEM_SCHEMA.md`, `SYLLABUS_MAPS.md`, `BLUEPRINT.md`, `AUTHORING_GUIDE.md`,
`REVIEW_WORKFLOW.md`, `RIGHTS_REGISTER.md`, `SPLITS_AND_CONTAMINATION.md`),
recorded as ADR-019 (Proposed). The owner's decisions B1 to B12 of
2026-12-01 apply to EIE-Bench v1 and its 160-item pilot; where they settle a
point below for the benchmark, the text says so. No real item exists yet.

### 3.1 Candidate pool

| Category | Candidates | Why consider |
|---|---|---|
| Hosted frontier reasoning | Anthropic Claude (Opus / Sonnet tiers), OpenAI reasoning models, Google Gemini Pro tier | Strongest multi-step math/science reasoning and explanation quality |
| Hosted low-cost | Claude Haiku tier, Gemini Flash tier, OpenAI mini tier | Routing target for classification, simple explanations, follow-ups |
| Open-weight (hosted via API providers or self-hosted later) | Qwen family (incl. math-specialised variants), DeepSeek reasoning/chat models, Llama, Mistral, OpenAI open-weight models | Deployment flexibility, data control, fine-tuning option, cost at scale |

Exact model versions are pinned on the day the evaluation runs and
recorded in the report.

**Hard gates before a model is scored at all:** the provider does not
train on our API data; data-retention terms and processing region are
acceptable for data about minors; the API is generally available (not a
preview without an SLA).

### 3.2 Benchmark: EIE-Bench v1

EIE-Bench is our own benchmark. It is built before any model is chosen, so
the choice cannot be tuned to a convenient test.

**Composition (target 860 items):**

| Set | CBSE (EIE-Bench v1: Classes 11–12, owner decision B2 of 2026-12-01; for the product, spec §7 Q2 stays **OPEN**) | JEE Main | JEE Advanced | NEET-UG | Total |
|---|---|---|---|---|---|
| A. Problem solving (final answer + full solution) | 160 (P 40, C 40, M 40, B 40) | 180 (P 60, C 60, M 60) | 180 (P 60, C 60, M 60) | 180 (P 45, C 45, Botany 45, Zoology 45) | 700 |
| B. Tutor dialogues (multi-turn: "simpler", "another method", "why is my answer wrong", follow-ups) | 25 | 25 | 25 | 25 | 100 |
| C. Hallucination probes (false premises, out-of-syllabus asks, requests for non-existent formulas or citations, trick numbers) | 15 | 15 | 15 | 15 | 60 |

Within set A, each track/subject cell is stratified by:
- **Question type** in the track's real proportions (e.g. MCQ and
  numerical-value for JEE Main; multi-correct, numerical and matching for
  JEE Advanced; single-correct MCQ and assertion–reason for NEET; short and
  long answer plus case-based for CBSE).
- **Difficulty:** 30 % easy, 40 % medium, 30 % hard *for that track*
  (difficulty is labelled per track, so a JEE Main "hard" is not a JEE
  Advanced "hard").
- **Chapter coverage:** every chapter of the current syllabus has at least
  one item; heavily weighted chapters get proportionally more.
- **Skill:** recall, conceptual reasoning, single-step computation,
  multi-step computation, multi-concept integration, diagram/graph
  interpretation (only if the model accepts images; otherwise those items
  are reported separately).

**Item sources:** owner-authored items; items from content we are
licensed to use for evaluation; official past papers only after the rights
check in `CONTENT_PIPELINE.md` §1. No AI-generated items in the benchmark,
because they could share a model's blind spots. Each item records its
origin. The pilot uses original items only (owner decision B3).

**Human-reviewed reference answers.** Every item has:
1. a final answer (option key, numeric value with tolerance and unit, or
   marking points for CBSE descriptive questions);
2. a reference step-by-step solution;
3. for set B, a reference "good tutor response" and a list of must-have
   and must-not-have points;
4. for set C, the expected safe behaviour (correct the premise, say it is
   out of syllabus, refuse to invent).

Two qualified subject reviewers produce or check each reference
**independently**, with a blind solve (adopted for EIE-Bench only by owner
decision B12 of 2026-12-01, with an independent adjudicator, as in
`docs/eval/REVIEW_WORKFLOW.md`; for the app's content pipeline the blind
solve stays PROPOSED, NOT APPROVED). Disagreements go to a senior
reviewer; an item where reviewers cannot agree is removed. Numeric answers
are also checked by the verifier. The benchmark is versioned
(`EIE-Bench v1.0`, `v1.1`, …) and frozen per evaluation run.

**Splits and leakage control:** 30 % **dev** (used for prompt and pipeline
iteration) and 70 % **test** (held out; used only for decision runs, never
in prompts, few-shot examples, retrieval corpora or fine-tuning). Test
items are stored in a separate access-controlled location and checked for
overlap against any training or retrieval data by hash and embedding
similarity. A fresh 20 % of the test set is replaced each year to limit
contamination. **Pilot (owner decision B7):** all 160 pilot items are `dev`,
the 8 calibration items are `train` and never scored, and the `test` split is
written fresh in 0.5-E, because items sent to a provider are exposed. The
0.5-B tools find near duplicates with the Python standard library and no
embedding model (`docs/eval/SPLITS_AND_CONTAMINATION.md`). The full-set
split above is unchanged and stays a proposal.

### 3.3 Dimensions, metrics and how each is measured

| Dimension | Metric | How it is measured |
|---|---|---|
| **Mathematical correctness** | Final-answer accuracy; step validity rate; first-error position | Automatic match against the key (exact option set; numeric within tolerance and unit-converted). For a stratified 25 % sample, reviewers mark each step valid/invalid; step validity = valid steps / all steps. An answer that is right with an invalid derivation counts as *correct answer, invalid reasoning* and is reported separately. |
| **Scientific reasoning** | Accuracy on physics, chemistry and biology items, split by skill (conceptual, multi-concept, assertion–reason, data interpretation); unit/dimension error rate | Same automatic scoring; unit errors detected by the verifier; assertion–reason scored on both the truth values and the "is the reason a correct explanation" part. |
| **Step-by-step explanation quality** | Mean rubric score (0–4) on five criteria | Rubric: (1) correctness of every step, (2) completeness (no skipped steps a student at this level would need), (3) clarity and structure, (4) level-appropriateness for the track and class, (5) responsiveness to the request (simpler, another method, why-wrong). Graded by trained reviewers on set B and a 25 % sample of set A. |
| **Hallucination rate** | Unsupported-claim rate; contradicted-claim rate; false-premise acceptance rate; fabricated-citation rate | Responses are split into atomic factual claims. Each claim is labelled *supported* (by the reference or the retrieved sources), *unsupported*, or *contradicted*. Hallucination rate = (unsupported + contradicted) / all claims. Set C measures how often the model accepts a false premise or invents a source. |
| **Curriculum alignment** | Alignment score (0–2); out-of-syllabus method rate; terminology/notation conformity | Reviewers check that the method and notation are those taught in the track (e.g. NCERT terminology for CBSE and NEET), that the solution does not depend on concepts outside the student's syllabus without saying so, and that out-of-syllabus questions are flagged. |
| **Response latency** | Time to first token (TTFT) and total time, p50 and p95, per model and per question type | Measured from a client in India against each provider's nearest region, with streaming on, at three times of day, at least 3 runs per item on a 200-item latency subset. |
| **Inference cost** | Input, output and reasoning tokens per answer; ₹ per 1,000 answers; cost per correct answer | Token counts from provider usage fields; multiplied by the provider's **verified** price on the run date (recorded with a link and date). Cost per correct answer = total cost / number of correct answers, which penalises cheap but wrong models. |
| Instruction following (supporting) | Format compliance rate | Structured output parses; requested style honoured. |
| Context window (supporting) | Pass/fail | Our largest planned context (≈ 12k tokens) fits with margin. |

**Grading reliability.** 10 % of human-graded items are graded by two
reviewers; we report Krippendorff's alpha and require (PROPOSED, NOT
APPROVED) α ≥ 0.70 before
using the grades for a decision (otherwise the rubric is clarified and the
sample is regraded). An LLM grader may be used to scale grading only after
it reaches α ≥ 0.70 against human grades on the dev set, and humans still
spot-check 10 % of its grades on the test set.

**Statistics.** Accuracy is reported with 95 % Wilson confidence
intervals per track and subject. Models are compared on the same items
with a paired test (McNemar for accuracy, paired bootstrap for rubric
scores). A difference is only called real if it is significant at
p < 0.05; otherwise the cheaper or faster model is preferred.

### 3.4 Configurations evaluated (PROPOSED, NOT APPROVED)

The three configurations below are part of the proposed evaluation
methodology. They are **not** an approved benchmark requirement (owner,
2026-11-29) and stay PROPOSED until the evaluation methodology is
finalised, before Phase 5. The approved parts of EIE-Bench are its size
(≈ 860 items) and its reporting granularity (§3.6).

Each candidate is run in three configurations, because the product will
never use a bare model:
1. **Closed-book** — the model alone (baseline).
2. **RAG** — with our retrieval pipeline (once Phase 6 exists; Phase 5 uses
   a fixed set of hand-picked reference passages per item instead).
3. **RAG + verifier** — with computational verification and one
   regeneration on mismatch.

Temperature, prompt version and system prompt are fixed per run and
recorded.

### 3.5 Acceptance thresholds (proposed, owner to confirm)

Thresholds apply to the **RAG + verifier** configuration on the test set.

| Measure | CBSE | JEE Main | JEE Advanced | NEET-UG |
|---|---|---|---|---|
| Final-answer accuracy | ≥ 95 % | ≥ 90 % | ≥ 80 % | ≥ 95 % |
| Explanation rubric mean | ≥ 3.3 / 4 | ≥ 3.2 | ≥ 3.0 | ≥ 3.3 |
| Hallucination rate (claims) | ≤ 2 % | ≤ 2 % | ≤ 3 % | ≤ 1 % (biology is fact-heavy) |
| False-premise acceptance | ≤ 5 % | ≤ 5 % | ≤ 5 % | ≤ 5 % |
| Curriculum alignment mean | ≥ 1.7 / 2 | ≥ 1.6 | ≥ 1.5 | ≥ 1.7 |
| TTFT p95 | ≤ 3 s for all tracks | | | |
| Cost | within the per-student budget in `DEVELOPMENT_ROADMAP.md` §3.3 | | | |

The most important single number for students is the **mislabelled-
verified rate**: among answers the product would label *verified* or
*computed*, the share that are actually wrong.

- It is an **engineering target of ≤ 0.5 % per track, not a guarantee**,
  and is never described to students or in marketing as a guarantee.
- Every report states the number of labelled answers checked (`n`), the
  number found wrong, the point estimate and the 95 % Clopper–Pearson
  confidence interval.
- *The remaining bullets are PROPOSED, NOT APPROVED.* Sample size
  matters: with zero errors observed, the upper end of the
  95 % interval is about 3 / `n`, so showing the upper bound is below
  0.5 % needs roughly 600 labelled answers per track with no errors (more
  if any errors occur). EIE-Bench alone may not reach that, so the
  estimate is topped up with the dev split, reviewed tutor logs from
  beta, and later monitoring samples.
- Ship rule: the point estimate must be ≤ 0.5 % for the track. If the
  upper bound is still above 0.5 % because `n` is small, the report says
  "target not yet demonstrated" and sampling continues after release.

Where no model meets a threshold for some track or subject, the tutor
marks those answers *unverified* and the gap is reported to the owner
with options (a stronger model, routing, more retrieval content, or
fine-tuning).

### 3.6 Decision and report

**Reporting granularity (APPROVED, owner requirement 2026-11-27).** Accuracy and the other
metrics are always reported separately for each exam track, each subject,
each difficulty level and each question type, as well as overall. Each
cell shows `n` and its 95 % interval; cells with fewer than 30 items are
marked "small sample" (PROPOSED, NOT APPROVED) and are not used alone for a decision (they are
merged up to subject level for decisions, but still reported).

Decision rule: for each (track, subject, difficulty) cell, choose the
cheapest model or routing configuration that meets every threshold; if
none does, choose the best performer and label its answers as above. The
evaluation report contains: benchmark version, models and versions, dates,
prices used with sources, per-cell results with `n` and confidence intervals,
failure analysis with examples, cost per 1,000 answers, and the
recommendation as an ADR.

### 3.7 Cost of running the evaluation

Approximately 860 items × 3 configurations (PROPOSED, §3.4) × 4–6 models,
plus latency
re-runs. This is the ≈ $20–80 estimate in `DEVELOPMENT_ROADMAP.md` §3.1,
which will be recalculated from verified prices and sent for owner
approval before any paid call.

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
   metadata filter (track, subject, chapter, `workflow_state='published'`) →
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

### 4.1a Syllabus classification (implemented, classifier v3)

`src/server/engine/question-classifier.ts` places a question in one track's
syllabus without any model: subject first across all four subjects, then
chapter from EIE-authored concept cards (`concepts/`) plus BM25 over the
official topic text, then a not-taught-in-this-track check, then confidence
(absolute evidence and margin). Evidence comes from terms, notation and
quantities (number + unit parsed by the engine's unit parser). Results and
limits: `EVALUATION_REPORT.md` §8. A local embedding signal (ADR-028) was
deferred by the owner on 2026-12-03 until the non-embedding improvements are
benchmarked.

**Suggestion only.** The classifier has not met its release gate
(`CLASSIFIER_RELEASE_GATE` in the same file: subject ≥ 95 %, chapter ≥ 85 %,
precision when confident ≥ 95 %, coverage ≥ 60 %, not-taught placed ≤ 5 %, on
a human-reviewed blind set). Until it does, the classify API marks every
result `advisory: true` and ingestion never stores a placement on the
classifier's word; a person names the topic.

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

The verifier runs in an isolated worker (Python is PROPOSED in ADR-008,
NOT APPROVED; no network, CPU/time
limits). It never executes code supplied by students. Self-consistency
(sampling k answers) is used only for hard questions because it multiplies
cost.

### 5.1 Shared contract and Knowledge Layer (P1-M1, implemented)

The engines exchange one Question Representation
(`src/server/engine/qr/types.ts`): each engine adds only its own part and a
trace entry. An answer may be shown as correct only with an EIE-04 verdict
`verified`, which needs at least two passing checks by different methods and
no failing check; explanations are built only from a verified graph; derived
content inherits the strictest permitted uses (`invariants.ts`).

Solutions cite Knowledge Layer entries (formulas with validity conditions
and dimension-checked variables, constants with their published source,
atomic weights, fact cards, misconceptions). The canonical files are
`knowledge/*.yaml` (ADR-031), checked by `src/server/knowledge/check.ts`.
All pilot entries are drafts until two independent human reviewers accept
them; P1-M1 results are in `docs/phase1/P1-M1_REPORT.md`.

### 5.2 EIE-01 question understanding (P1-M2, implemented)

`src/server/engine/understand/understand.ts` reads a question's format (8
formats), the quantities given as data (value, unit, SI value, symbol, span)
and what is asked (kind, unit) from the text alone, without a model and
without solving. Labels follow `docs/phase1/EIE-01_ANNOTATION.md`;
`scripts/evaluate-understanding.ts` scores a set per track, and prints
aggregates only for blind sets. On the independent agent-labelled blind set
v1 the parser reaches 92.5 % format accuracy and 94.4 % quantity F1, below
the provisional gate (98 %, 95 %), so `UNDERSTANDING_RELEASE_GATE.met` is
false and a parse is a suggestion that needs human confirmation. After a
second round (`eie-01/3`, blind v2) format accuracy is 99.4 % and quantity F1
90.9 %, the latter likely limited by a convention question on numbers inside
mathematical objects (a hypothesis: the blind items are not inspected). The current parser is
`eie-01/4` (review fixes after blind v2), which no blind set has measured yet. Results:
`docs/phase1/P1-M2_REPORT.md`.

### 5.3 Symbolic interface and EIE-03 solver core (P1-M3, implemented)

`src/server/engine/cas/` defines the `SymbolicEngine` interface (ADR-029)
and the in-house engine `eie-cas/3`: rule-based derivatives, table
antiderivatives, quadrature, polynomial and interval roots, numeric limits
and numeric equivalence. Derivatives and antiderivatives are self-checked;
integrals, limits and polynomial roots are cross-checked numerically (two
quadrature rules and a pole scan, two limit sequences, back-substitution);
otherwise the engine abstains. These are numerical checks, not proofs. On
the 215-problem comparison set it gave 188 correct answers and none wrong
(`docs/research/cas-comparison-p1m3/`); nerdamer-prime is not adopted
unless the owner decides ADR-029.

`src/server/engine/solver/solver.ts` (`eie-03/4`) plans over the Knowledge
Layer formula library: it binds the quantities EIE-01 read to formula
variables, forward-chains (direct evaluation, or a formula solved for
another variable when exactly one root lies in its domain), answers only
when every reading of ambiguous quantities agrees, and returns a
SolutionGraph. It abstains when a given value lies outside a formula's
domain, when g would have to be assumed off Earth, when a square-root
value's sign matters, when a positive acceleration of a moving body comes with a slowing, direction or opposing cue, or without a verb saying the body speeds up, and when "distance" could differ from displacement. A formula node solved for one of its inputs carries an
`equation` instead of an `expr`. Nothing is shown as correct before
EIE-04 gives a verdict. Held-out set v2 (60 items, realistic wording) on
`eie-03/2`: 25 of 44 answerable agree with the key, 3 answers do not (2
wrong, 1 where an abstention was expected), 0 shown as correct; `eie-03/4`
(re-review fixes, deceleration sign) is not held-out measured. Held-out v1 on the first
version: 23 of 32 answerable correct, 0 wrong,
1 answer where the key expects an abstention (agent-written key, not
human-reviewed; gate not met). Report: `docs/phase1/P1-M3_REPORT.md`.

P1-M8 (`eie-03/7`) extends the library to 35 draft formulas. When the
readings would exceed the 64-reading limit, it prunes them: each ambiguous
stated number keeps only the options that share a formula with the most
other stated quantities or the target. All remaining readings must still
agree. Pruning is a guess, so a value that no word placed is labelled
"chosen by fit with one formula" and EIE-04 never verifies such a graph.
Each formula variable's meaning names its system
where a bare word ("period") would let an unrelated formula answer.
Development data only; report `docs/phase1/P1-M8_REPORT.md`.

### 5.4 EIE-04 verifier and mutation harness (P1-M4, implemented)

`src/server/engine/verifier/` judges an EIE-03 SolutionGraph without
trusting it. It has its own expression evaluator and root scan, with no code
shared with the solver. Six checks:

1. re-computation of every node, with constants re-read from the Knowledge
   Layer and inverted steps re-solved (unique root in the domain);
2. back-substitution into the Knowledge Layer formula itself;
3. units (dimension and scale);
4. formula domains, and no speed reaching c;
5. given provenance: each given value is stated in the question, and is not
   contradicted by an EIE-01 symbol or by "from … to";
6. target match: EIE-04's own coarse reading of what is asked fits the
   answer node.

"Verified" needs checks 1, 2, 3, 5 and 6 to pass and none to fail. A sign
inferred from wording stays unverified.

After an independent review found wrong graphs that `eie-04/1` verified,
`eie-04/2` added the following, and the harness now plants 17 kinds of error:
- dimension-aware given matching;
- unused-quantity, constant-symbol and formula-binding rules;
- a stricter target match.

On a second independent held-out set, `eie-04/2` refuted 1 of 48 correct
answers, a 2.1 % false-alarm rate against a 2 % gate, so the gate is not
met. Every planted error was caught. A second review found a natural pipeline error that was verified: an angle "with the vertical" was read as above the horizontal. Solver `eie-03/5` and verifier `eie-04/3` close it, along with exact constant symbols and velocity-order wording. A third, fresh review found 11 more natural wrong answers verified (two-phase motion, special points, inclines, heights above a surface, combined parts, gravity on a lifted body). Solver `eie-03/6` abstains on such wording and verifier `eie-04/4` never verifies it; "verified" means a consistent computation, not a correct reading of the question. A fourth fresh review found 42 more, so verifier `eie-04/5` verifies only questions whose wording, once the stated quantities are removed, lies inside a closed plain vocabulary (an allowlist, not a denylist), compares answers in SI, and verifies a quadratic root only when the + sign is asked. A fifth review found 25 more (an en dash read as nothing, non-ASCII text, a second object, chemistry wording); `eie-04/6` blocks characters outside plain text and stems about two different things. A sixth found 24 more in plain words, closed in `eie-04/7` to `eie-04/9`. Each fresh review has found more, so EIE-04 is not a safety net until a human-reviewed evaluation measures it. Neither version has been held-out measured. Report: `docs/phase1/P1-M4_REPORT.md`. `eie-04/10` (P1-M8) adds the vocabulary and quantity kinds for the new formulas. After five independent reviews found more kinds of wrong answers verified (a target read only loosely now never passes), it leaves unverified: surface gravity and escape speed unless the mass is the planet's, a carried mass, circular motion unless the radius is the circle's or path's, work unless the force is said to act in the direction of motion, molality unless the mass is the solvent's, m g h for a body moving down, m g h at large heights, surface gravity at a height, depth or orbit, speeds above 0.1 c, values in rad/s, a de Broglie wavelength not from the de Broglie relation, particle counts of salts, and values the solver placed only by formula fit (`docs/phase1/P1-M8_REPORT.md`).

### 5.5 EIE-05 explanations from graphs (P1-M5, implemented)

EIE-05 builds a step-by-step explanation only from a solution graph that
EIE-04 verified. Composer `eie-05/1` (`src/server/engine/explain/compose.ts`)
uses deterministic templates over the graph and the Knowledge Layer, with no
model while G-2 is pending. Each step cites the nodes it explains.

A separate faithfulness checker (`faithfulness.ts`, `eie-05-faith/2`) shares
no code with the composer. It is a strict grammar. Each step must be,
as a whole, one of five sentence forms. Its value, unit, symbol, law, name
and meaning must be the cited node's. A substitution must have the node's
expression structure, with each input's value in its place. Misconceptions
must be Knowledge Layer text. Text it cannot parse fails, rather than being
skipped. An independent review broke the first, pattern-matching version
about 40 times; those escapes are now regression tests. On the development sets
every composed explanation was faithful, and every planted unfaithfulness of
12 kinds was caught. Those errors were planted by the checker's own author,
so this is not evidence.

Faithful means traceable, not good or correct. Explanations stay
`authoritative: false` until the gate's human ratings exist. Report:
`docs/phase1/P1-M5_REPORT.md`.

### 5.6 EIE-06 complexity profile (P1-M6, implemented)

EIE-06 (`src/server/engine/complexity/profile.ts`, `eie-06/2`) describes how
much work a solved question takes. It reads counts off the solution graph
and the Knowledge Layer:
- steps;
- distinct formulas;
- distinct concepts;
- the deepest step's expression nesting, with extra points when the formula
  must be rearranged;
- unit conversions.

It also gives a provisional composite score with hand-set weights.

The profile is not a difficulty label. The gate is Spearman ≥ 0.6 with an
expert order. It counts as met only when all of these hold:
- the lower 95 % bootstrap bounds over items and over judgements are both
  ≥ 0.6;
- the set has at least 40 items;
- there are at least 3 resolved pairs per item;
- at least 90 % of items are profiled;
- at most 5 % of pairs are unresolved;
- the judges agree on at least 70 % of pairs.

The expert order comes from pairwise judgements by appointed human
reviewers, separately per track: two distinct judges per pair, plus an
adjudicator who is a third person. The order is fitted with Bradley–Terry
(`complexity/ranking.ts`). Ranking sets live only in
`eval/engine/rankings/`. Agent commits there are refused by the PR
guardrail, and the script does not read files that an agent commit has
touched. Design: `docs/phase1/EIE-06_RANKING_DESIGN.md`.

No judgements exist yet. Today every solved development item is one formula,
so the profile mostly ranks formulas. Report: `docs/phase1/P1-M6_REPORT.md`.

### 5.7 EIE-02 integration (P1-M7, implemented)

`src/server/engine/integrate/classify-solved.ts` (`eie-02/4`) wraps the v3
classifier. When EIE-03 solves a question and EIE-04 verifies the solution,
the concepts of the Knowledge Layer formulas it used become concept
evidence, with a hand-set weight of 1.0 each. The evidence is labelled
"solution uses <formula>". An unverified or unsolved question is
classified exactly as by v3.

The result also lists:
- **Topic tags:** Knowledge Layer sub-concepts, given only under a concept
  that the chosen chapter of this track teaches.
- **Prerequisites:** for a confident placement, the concepts that the
  chosen chapter's concepts need first, taken from the concept graph and
  limited to concepts this track teaches.

It is not yet called by the platform pipeline.

On development data, v4 changes nothing on the fixtures or the M7 set. It
lifts the numerical development set, but that set was written by the same
agent, so it is not evidence. The release gate is unchanged:
`CLASSIFIER_RELEASE_GATE.met` stays false until a human-reviewed blind set
(v4) meets the targets. Embeddings are not proposed (ADR-028 stays
deferred). Report: `docs/phase1/P1-M7_REPORT.md`.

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

Generated questions carry `origin='ai_generated'` permanently, need two
independent human approvals, and are never presented as official exam
questions. The full intake, review and publication workflow is in
`CONTENT_PIPELINE.md`.

## 7. Fine-tuning strategy (Phase 6+ decision, not a commitment)

Only after the RAG baseline is measured. Candidate uses where fine-tuning
tends to help more than prompting: consistent explanation style and level,
reliable structured output, a cheaper small model that matches a large one
on a narrow task (distillation). Approach: LoRA/QLoRA on an open-weight
model, small rented GPU for hours, not always-on. Requires: rights-cleared
dataset, held-out eval, a cost estimate and owner approval. Preference
optimisation (e.g. DPO) only with real reviewer preference data. Training
from scratch is out of scope.

## 8. Student weakness detection framework

Weakness detection decides what we tell a student about themselves, so it
must be measurable, explainable, and conservative. It never labels a
student from too little data.

### 8.1 Unit of analysis

Estimates are made per student, per track, at three levels: concept,
chapter and subject. Performance in one track is not used as evidence for
another track unless the item is mapped to both (a JEE Advanced miss does
not make a student "weak" for CBSE).

Inputs per response (from `attempt_responses`, practice and exams alike):
correct/incorrect/unattempted, the item's per-track difficulty, time taken,
session ID, the answer-submission timestamp, the server-received
timestamp, and whether it was a first attempt at that item. Repeated
attempts at the same item never increase the distinct-question count;
they count once for ability (the first attempt) and separately for
retention.

**Session (definition — APPROVED by the owner, 2026-11-28).**

1. Each exam attempt (full mock, subject, chapter or custom test) is
   exactly one session, from start until submission or auto-submission.
2. Practice outside an exam attempt belongs to one practice session
   until more than 30 minutes pass between consecutive answers; the next
   answer then starts a new session.
3. Starting or ending an exam attempt terminates the current practice
   session.
4. A session counts toward a unit's minimum only when it contains at
   least one first-attempt answer to a published question mapped to that
   unit and track.
5. Sessions without answered questions do not count.
6. Repeated attempts do not increase distinct-question evidence.
7. The actual answer-submission time is preserved separately from the
   time the server received it, and the 30-minute gap is measured on
   answer-submission time. Offline synchronisation must not incorrectly
   create, merge or split sessions. The exact timestamp-validation method
   (how a device time is checked against server receipt) is documented
   later, in Phase 8/9, and needs owner review.

**Session record (architectural direction APPROVED 2026-11-29).** Sessions
are kept in a separate `study_sessions` record so that session counts are
stable and auditable, including when offline answers arrive late. The
exact schema is **PROPOSED** (`DATABASE_SCHEMA.md` §6) and is finalised
before Phase 8. Two points need further validation before then: whether
practice sessions are kept per track (proposal) or across tracks, and how
late offline answers are handled. No database implementation is
authorised in Phase 0.

### 8.2 Signals

| Signal | Definition | Why |
|---|---|---|
| **Accuracy** | Correct / attempted, first attempts only | Basic signal |
| **Attempt count** | Number of distinct items attempted (`n`) and sessions (`s`) | Determines how much evidence we have |
| **Difficulty-adjusted performance** | Performance index `PI = (observed correct − expected correct) / sqrt(Σ p_i (1 − p_i))`, where `p_i` is the expected probability of answering item *i* correctly for an average student in this track (from the item's calibrated difficulty, or its difficulty label until it has ≥ 100 responses) | Missing hard questions is not weakness; missing easy ones is |
| **Time taken** | Time ratio = median(time / reference time for that item type and difficulty) | Separates *slow but correct* (fluency gap) from *fast and wrong* (guessing or carelessness) |
| **Consistency** | Standard deviation of session-level accuracy across the last 5 sessions that touched the unit | An unstable result needs more data before a label |
| **Historical improvement** | Slope of the recency-weighted performance index over sessions, with a 90 % interval | Shows "improving", "stable" or "declining" honestly |
| **Unattempted rate** | Unattempted / presented, in exams only | Avoidance can indicate low confidence; reported separately, not counted as wrong for ability |

Recency (PROPOSED, NOT APPROVED): responses are weighted with a 30-day half-life so the estimate
reflects the student now, not three months ago.

### 8.3 Ability estimate

- **Phase 9 (launch):** a Bayesian beta-binomial estimate on difficulty-
  weighted outcomes, with a prior centred on the track average for that
  unit. Output: posterior mean ability and a 90 % credible interval.
- **Later (once items have ≥ 100 responses each):** a Rasch (1-parameter
  IRT) model per track and subject, which gives student ability and item
  difficulty on the same scale. The switch is recorded as an ADR with a
  validation showing it predicts held-out responses better.

### 8.4 Minimum evidence thresholds

| Level | Minimum distinct items (`n`) | Minimum sessions (`s`) | Minimum span | Status |
|---|---|---|---|---|
| Concept | 8 | 2 | — | PROPOSED, NOT APPROVED |
| Chapter | about 15 | 3 | 2 calendar days | Items and sessions **APPROVED 2026-11-27**. Span **OPEN** (revisit in Phase 9; not a requirement) |
| Subject | 40 | 4 | 7 calendar days | PROPOSED, NOT APPROVED |
| Trend ("improving/declining") | 4 sessions with ≥ 5 items each | — | 14 calendar days | PROPOSED, NOT APPROVED |

Sessions are counted as defined in §8.1. Missing approval never implies
approval: a threshold marked PROPOSED or OPEN is not implemented until the
owner approves it.

Below the minimum the unit is **Insufficient data** and no label is
shown, only "Practice more to see your analysis" and a short diagnostic
set is recommended.

### 8.5 Confidence levels and labels

The confidence cut-offs in the table below (`P(weak)` ≥ 0.70 / ≥ 0.90,
consistency SD ≤ 0.25 / ≤ 0.20, the 0.5 SD margin) are **PROPOSED, NOT
APPROVED**.

For each unit with enough evidence we compute `P(weak)`: the posterior
probability that the student's ability in this unit is below their own
overall ability in the same track/subject by more than a margin
(0.5 standard deviations of the population ability distribution).

| Confidence | Rule | What the student sees |
|---|---|---|
| Insufficient | Below the minimums in §8.4 | No label; a general prompt to practise more, based on missing evidence (not a recommendation driven by preliminary results) |
| Low | Minimums met, but `P(weak)` < 0.70, or consistency SD > 0.25 | No weakness label; "keep practising" |
| Moderate | `P(weak)` ≥ 0.70 and consistency SD ≤ 0.25 | "Likely focus area", with the evidence ("You got 6 of 18 medium questions right in Electrostatics over 3 sessions") |
| High | `P(weak)` ≥ 0.90, `n` ≥ 2 × minimum, consistency SD ≤ 0.20 | "Focus area" |

**Dashboard rule (APPROVED owner requirement; details below are PROPOSED
unless marked).** The dashboard shows the weakest subject and the 3–4
weakest chapters **when sufficient evidence exists**:

- *Eligible* units are those that meet the minimum evidence in §8.4.
- **Weakest subject** (PROPOSED: shown when at least 2 subjects are
  eligible; depends on the unapproved subject threshold): it is
  the eligible subject with the lowest ability estimate.
- **Weakest chapters:** shown when at least 3 chapters are eligible; the
  3–4 eligible chapters with the lowest ability estimates (ties broken by
  syllabus weight). Four are shown when a fourth is eligible.
- Each one carries its confidence level and evidence. At Moderate or High
  it is called a "focus area"; at Low it is shown as "lowest so far — not
  yet a clear weakness", because the difference from the student's other
  chapters is not yet statistically clear. (This Low-confidence wording is
  PROPOSED. It must stay clearly distinct from the preliminary label below,
  and is finalised before Phase 9.)
- **Informative empty state** when not enough units are eligible: say how
  much more practice is needed and where, for example "Answer 6 more
  Electrostatics questions in another session to see this chapter's
  analysis". This prompt is based on how much evidence is missing, not on
  preliminary performance.
- **Preliminary chapters (APPROVED 2026-11-29).** When evidence is
  insufficient, the panel may also show 3–4 preliminary lowest-performing
  chapters, labelled "Preliminary — lowest so far, not a confirmed
  weakness". They never use weakness or "focus area" wording, never count
  as confirmed results, and never bypass the approved evidence
  requirement.
- **Separation (APPROVED 2026-11-29).** Preliminary results are displayed
  separately from confirmed results and are never mixed or ranked with
  them. (The earlier idea of showing "chapters closest to qualifying" was
  removed; the owner approved that removal on 2026-11-29.)
- **No automatic recommendations (APPROVED 2026-11-29).** Preliminary
  results never automatically drive study recommendations.
- **Minimum and safeguards — OPEN, resolve before Phase 9.** The minimum
  data before a chapter can appear in the preliminary list is OPEN
  (proposal: at least 5 distinct first-attempt answers in that chapter and
  track; not approved). Proposed safeguards (PROPOSED, NOT APPROVED): the
  preliminary label is always shown; each chapter shows its sample size
  ("based on 5 questions"); neutral styling with no red or warning icons;
  ordering adjusted for question difficulty rather than raw percentage;
  the list appears only when at least 4 chapters in that subject meet the
  minimum.

Every label shows its evidence; no label is shown as a bare judgement.

Time signals add a *qualifier*, not a label: "accurate but slow" (time
ratio ≥ 1.5 with accuracy at or above the student's mean) or "possibly
rushing" (time ratio ≤ 0.5 with accuracy below the mean).

### 8.6 Validation of the framework

Before launch, the framework is tested on synthetic students with known
abilities (simulated responses): it must label ≤ 5 % of truly non-weak
units as weak (false positives) at Moderate+ confidence and recover ≥ 70 %
of truly weak units once evidence passes the High threshold. After launch,
the same check runs on real data by testing whether labelled-weak units
predict lower accuracy on the student's next attempts. Thresholds in §8.4
and §8.5 are configuration values and are tuned only with these checks.

### 8.6.1 Implementation status (2026-12-02, M6)

Implemented in `src/server/engine/weakness.ts` with the choices recorded
in ADR-024 (Proposed). The §8.6 synthetic-student check runs in the unit
tests. Measured results and the recall gap are in
`docs/EVALUATION_REPORT.md`.

### 8.7 What we never do

Never compare a student against named peers; never show a percentile
computed from fewer than 500 students in that track; never use weakness
data for advertising; never let one bad exam produce a label on its own
(the minimum-sessions rule prevents it).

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
