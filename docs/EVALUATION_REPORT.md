# EIE evaluation report (M7, first complete implementation)

Date: 2026-12-02. Branch `claude/project-thread-4yro22-m7`, stacked on M6.
Everything here ran on the development container against a **local**
Supabase stack. No model, no paid service, no hosted project. Raw output:
`eval/engine/results/latest.json`, produced by `node scripts/evaluate-engine.ts`.

**Read this first.** These numbers describe small, synthetic, self-written
test sets. They are evidence about the engine's behaviour, not accuracy
claims about real exam questions, and nothing here is production ready.

## 1. Test suite

| Suite | Result |
|---|---|
| Typecheck, lint, format | pass |
| Unit (Vitest) | 118 passed, 24 skipped (the skipped ones are the integration tests, run below) |
| Integration against local Supabase (`src/server`) | 112 passed, 15 files |
| Database and RLS (pgTAP) | 98 passed, 6 files |
| E2E (Playwright, mobile and desktop) | 22 passed |

Per track: the integration suite answers every fixture question for CBSE,
JEE Main and NEET in practice mode and checks that the database grade and the
engine's verification agree on each one. JEE Main exam mode is scored +4/−1
after submission. CBSE exam mode is refused because no official pattern is
loaded. JEE Advanced is refused because it has no syllabus or questions.

## 2. Measurements

### 2.1 Answer verification (held-out verifier cases from the EIE-Bench harness)

40 known-wrong and 18 known-right cases (numeric, integer, symbolic, MCQ consistency).

| Mode | False accepts | Known-right verified | Agreement with expected outcome |
|---|---|---|---|
| Student mode (bare number read in the key's unit) | 1 of 40 | 18 of 18 | 38 of 40 |
| Model mode (`requireUnit`, new in M7) | **0 of 40** | 18 of 18 | 39 of 40 |

- The one student-mode false accept is "12" for a key of 12 m/s. That is
  intended for students, who see the unit beside the box, but it was wrong for
  model output. **Fixed:** the engine now checks provider answers with
  `requireUnit`.
- The remaining disagreement: "0.5 m" against a unitless key returns
  `not_checkable` where the fixture expects `mismatch`. It is conservative (not
  a false accept) and left as is.

### 2.2 Reference solutions catch wrong keys

All 34 fixtures with a reference solution reproduce their key. 119 mutated
keys (scaled numeric values, off-by-one integers, every wrong MCQ option)
were all flagged `key_mismatch` (**119 of 119**). Two fixtures (biology,
conceptual) have no computable solution and stay `unverified`.

### 2.3 Hallucination resistance

- A scripted provider that answers all 36 fixtures wrongly: 0 verified
  (23 `key_mismatch`, 13 `unverified` because the answer had no unit).
- The null provider (the default at ₹0) returns `unverified`, never an answer.
- Parser fuzz, 20,000 random inputs: 0 crashes other than typed parse errors,
  slowest input 1.3 ms, 5,000-deep nesting rejected in 0.02 ms.

### 2.4 Syllabus classification

The classifier was frozen before the held-out set (49 new stems, 3 off-syllabus)
was written. "Precision" is accuracy on the items it chose to classify.

| Track | Held-out top-1 | Top-3 | Classified | Precision when classified | Off-syllabus wrongly placed |
|---|---|---|---|---|---|
| CBSE | 24/46 (52 %) | 41/46 (89 %) | 34/46 | 22/34 (65 %) | 0/3 |
| JEE Main | 25/37 (68 %) | 32/37 (86 %) | 31/37 | 22/31 (71 %) | 3/12 |
| NEET | 23/36 (64 %) | 31/36 (86 %) | 29/36 | 22/29 (76 %) | 2/13 |

On the 36 development fixtures it was tuned on, top-1 is 87–92 %. **The gap
to 52–68 % held-out is overfitting.** Typical errors cross subjects: fluid flow
and elasticity placed in biology, thermal expansion and RMS speed in maths,
radioactive half-life in chemical kinetics, and adjacent chapters (rolling
vs. laws of motion, redox vs. equilibrium).

What protects students today: since 2026-12-03 (owner decision) the
classifier only suggests. Ingestion with topic `auto` returns the suggested
topic and stores nothing; a person confirms by naming the topic. This stays
so until `CLASSIFIER_RELEASE_GATE.met` is set, which needs a blind run on a
human-reviewed set meeting every target and the owner's approval. No
question can be published without human review in any case.

### 2.5 Weakness detection (AI_ARCHITECTURE §8.6, simulation, seed 42, 200 students)

| Items per chapter | False positive at Moderate+ | Recall at High (truly weak) | Recall at High (clearly weak) |
|---|---|---|---|
| 32 | 1.9 % | 24 % | 37 % |
| 48 | 2.1 % | 35 % | 57 % |
| 64 | 0.8 % | 41 % | 64 % |
| 96 | 0.7 % | 51 % | 79 % |

The FP target (≤ 5 %) is met. The 70 % recall target is met only for clearly
weak chapters at about 6× the minimum evidence. Simulated data cannot
validate the model on real students.

### 2.6 Latency (single process, development container, not a capacity figure)

Per call: unit-aware numeric verification 0.008 ms, symbolic equivalence
0.014 ms, reference solution 0.005 ms, classification 0.062 ms. API p50/p95
were **not measured** in M7. No load test exists, so there is no capacity
claim (CLAUDE.md §5.7).

## 3. What works

- Computation-based verification with units, symbolic equivalence and MCQ
  consistency, with no false accepts in model mode on the held-out cases.
- Reference solutions that catch every wrong key in the mutation test.
- Grading in SQL, in agreement with the engine on every fixture. Practice
  and exam flows per track, with time limits enforced on the server.
- RLS on every user table. Students write only through security-definer
  functions.
- Honest empty states and abstention: weak evidence produces "not enough
  evidence", not a guess.

## 4. What does not work yet, and weaknesses

1. **Classifier accuracy** on unseen questions (52–68 % top-1) is too low to
   place questions without review. Lexical BM25 has no notion of subject
   context.
2. **No solver at ₹0.** The engine verifies and checks keys, but cannot solve
   a new question without a reference solution. Model-backed solving is
   blocked on approval of a provider.
3. **Content volume.** 36 synthetic fixtures. There is no real question bank,
   no CBSE paper pattern and no JEE Advanced content.
4. **Weakness recall** is below target at realistic evidence levels, and the
   thresholds are provisional.
5. **Evaluation sets are small and self-written.** The held-out classifier set
   has 49 items, so ±10 points is within noise. The verifier cases are 58.
6. **Not measured:** API latency under load, the Google OAuth round trip, and
   behaviour on a hosted Supabase project.

## 5. Prioritised improvements

1. Restrict classification by subject. Ask for the subject at ingest, or
   predict it first, then pick the chapter within it. Re-measure on a **new**
   held-out set: the current one has now been seen.
2. Approve a solver provider (local or hosted, cost decision for the owner)
   and run it through the existing `requireUnit` verification and EIE-Bench
   gates.
3. Grow the reviewed question bank through the content pipeline.
4. Gather real (consented) response data before tightening the weakness
   thresholds, then re-run §8.6.
5. Load-test the API routes on a free tier before stating any capacity figure.

## 6. Stabilisation re-evaluation (2026-12-02)

Raw numbers: `eval/engine/results/latest.json` (`classifier_v2_blind`) and
`eval/content/results/latest.json`. Re-run with `node scripts/evaluate-engine.ts`
and `node scripts/evaluate-extraction.ts`.

### 6.1 Classification on a blind set (subject first, then chapter)

A new set of 120 stems (`eval/engine/classifier-v2.yaml`) was written and
frozen by hash (`classifier-v2.sha256`) before the classifier was run on it,
and nothing was tuned afterwards. Each track is scored on its own; an item
counts for a track only if that track's syllabus teaches the topic. Items the
track does not teach ("none") test whether the classifier wrongly places them.

| Track | Subject top-1 | Chapter top-1 (flat / subject-first) | Chapter top-1 with the subject given | Precision when confident (subject-first) | "Not taught" items placed confidently | Tricky items, subject right |
|---|---|---|---|---|---|---|
| CBSE | 85/112 (76 %) | 48 % / 48 % | 54 % | 45/70 (64 %) | 6/8 | 3/10 |
| JEE Main | 75/89 (84 %) | 55 % / 57 % | 63 % | 45/66 (68 %) | 12/31 | 5/9 |
| NEET | 79/91 (87 %) | 54 % / 55 % | 63 % | 39/59 (66 %) | 9/29 | 4/7 |

Top-3 chapter accuracy is about 65–73 %. JEE Advanced has no syllabus map
yet and was not evaluated.

Findings: subject detection is reasonable (76–87 %), but the lexical chapter
classifier tops out around 55 %, and subject-first routing adds only 0–2
points. It has no way to say "this track does not teach this", so it places
many off-syllabus items confidently. **It is not accurate enough to place
questions without a human**, which is how it is used today (suggestions only;
publication needs independent review). Improving it needs either a
model-assisted classifier evaluated on this blind set, or much richer
per-chapter vocabularies; both are next-phase work.

### 6.2 Extraction, OCR and formula extraction

Synthetic documents only (seed 7: 6 generated PDFs, 12 pages, 48 questions,
10 MCQs, 32 keyed answers, 12 formulas), single-column Helvetica. These are an
**upper bound**; real scanned books with two columns, diagrams and typeset
maths will be worse, and no real book was used (no licence permits it yet).

| Path | Character error rate | OCR confidence | Questions found (recall / precision) | MCQ options exact | Answers linked from key | Question type | Formulas |
|---|---|---|---|---|---|---|---|
| Text layer | 0.65 % | — | 100 % / 100 % | 100 % | 100 % | 100 % | 100 % |
| OCR, 150 dpi | 0.86 % | 95 | 100 % / 100 % | 100 % | 84 % | 94 % | 50 % |
| OCR, 300 dpi | 0.85 % | — | 100 % / 100 % | 100 % | 88 % | 96 % | 50 % |

OCR loses "×" and turns superscripts into letters (t² → "tt"), which halves
formula recall and breaks some answer-key lines. Formula extraction from
scans needs a maths-aware OCR step before scanned books can be ingested.

## 7. Why chapter classification is weak (diagnostics, 2026-12-03)

`scripts/dev/classifier-diagnostics.ts` → `eval/engine/results/diagnostics.json`.
Development data only: the M7 held-out set (written after the classifier was
frozen, seen once in M7) and the seed fixtures. **The blind v2 set was not read**;
its hash still matches `classifier-v2.sha256`.

M7 held-out items (CBSE 46, JEE Main 37, NEET 36 labelled item–track pairs):

| Finding | CBSE | JEE Main | NEET |
|---|---|---|---|
| Chapter top-1 (current classifier) | 24 (52 %) | 25 (68 %) | 23 (64 %) |
| Error: wrong subject | 10 | 5 | 4 |
| Error: right subject, wrong chapter | 12 | 7 | 9 |
| Gold chapter in top 3 | 41 (89 %) | 32 (86 %) | 31 (86 %) |
| Top-1 if the true subject were given | 29 | 28 | 26 |
| Top-1 **without** the concept lexicon | 30 | 27 | 26 |
| Question shares ≥ 2 terms with its gold chapter | 35 | 30 | 31 |

Conclusions:

1. **The concept lexicon is overfitted.** It was written while looking at the
   36 fixtures; it raises fixture accuracy but lowers held-out accuracy by 2–6
   items per track.
2. **The signal is usually present but not decisive.** The right chapter is in
   the top 3 for 86–89 % of items and shares two or more terms with the
   question for 76–86 %, so wrong chapters share as many words. Words in
   syllabus topic names cannot separate adjacent chapters (rolling vs laws of
   motion, redox vs equilibrium).
3. **Syllabus text is thin, especially for CBSE.** 74 of 105 CBSE chapters
   have a single topic row; the median chapter has 20 distinct terms. Merging
   topic rows into one document per chapter changed nothing (24→25, 25→25,
   23→23).
4. **Subject errors are about 45 % of errors.** Knowing the subject would add
   3–5 items per track (8–11 points); the rest are within-subject confusions.

Improvement plan and targets: see the stabilisation report (section 7); in
short, rebuild chapter knowledge as EIE-authored concept cards (terms,
formulas, quantities and units per chapter), add quantity/formula features,
subject-specific second stages, track-coverage abstention, and a reranker
over the top three. Every change is developed on development data and
judged on a new independently written blind set (v3); v2 stays a
once-per-release regression check.

## 8. Classifier v3: concept cards, quantity features, subject stage, not-taught detection (2026-12-03)

Owner-approved improvement steps 1–5 (2026-12-03), implemented at commit
`964540d` and frozen there before any blind read.

| Step | What changed | Where |
|---|---|---|
| 1 | Concept lexicon (query expansion) removed | `classify.ts`; `lexicon.ts` deleted |
| 2 | EIE-authored concept library (about 140 concepts) and one concept card per chapter: CBSE 105, JEE Main 54, NEET 50, each track written out separately | `concepts/library.ts`, `concepts/cards.ts` |
| 3 | Quantity, unit and formula features: number + unit parsed by the engine's unit parser, mapped from physical dimension to concepts (Ω → circuits, μF → capacitors, kJ mol⁻¹ → chemical thermodynamics, s⁻¹ → kinetics); notation patterns (ΔG, Ksp, dy/dx, ∫, sin²x) | `concepts/features.ts` |
| 4 | Subject decided first over all four subjects from concept evidence (lexical vote only as fallback), then chapters only within that subject | `question-classifier.ts` |
| 5 | Not-taught detection: a concept with no card in the track, or a subject the track does not have, gives a reasoned abstention (`not_in_track`, `subject_not_in_track`) | `question-classifier.ts` |

Every result carries the concept evidence that produced it (terms, notation,
quantities), so a reviewer can see why.

**Data discipline.** Thresholds and cards were developed on development data
only: the 36 seed fixtures and the M7 held-out set
(`scripts/dev/classifier-dev-eval.ts`). The blind sets are read only by
`EIE_BLIND_EVAL=1 node scripts/evaluate-engine.ts`, which checks each file
against its committed SHA-256. A new blind set **v3** (146 items, SHA-256
`ece864d9…`) was written for this step by the independent
`question-classifier` agent from the syllabus alone; the classifier author did
not read it, and the author did not open per-item blind errors. One caveat:
the agent's hand-back note named a few of its own label judgement calls in
words (for example that CBSE has no chapter for the parallel-axis theorem or
for animal tissues). No card was changed after that note; v3 was frozen first.

**Development data (seen, tuned on — not an accuracy claim).**
`eval/engine/results/classifier-v3-dev.json`

| Track (n) | Subject top-1 | Chapter top-1 | Precision when confident | Coverage | Not-taught placed confidently |
|---|---|---|---|---|---|
| CBSE (82) | 93.9 % | 90.2 % | 97.2 % | 87.8 % | 0 of 3 |
| JEE Main (67) | 95.5 % | 91.0 % | 95.0 % | 89.6 % | 0 of 12 |
| NEET (63) | 92.1 % | 90.5 % | 96.3 % | 85.7 % | 0 of 13 |

**Blind evaluation, one run at `964540d`.**
`eval/engine/results/blind-v3-964540d.json`. "Before" is the old
hierarchical classifier with the lexicon already removed (step 1), on the
same items.

Blind v3 (fresh, never seen):

| Track (n; not-taught n) | Subject top-1 | Chapter top-1 | Top-3 | Precision when confident | Coverage | Not-taught placed confidently |
|---|---|---|---|---|---|---|
| CBSE (122; 24) | 72.1 → **82.0 %** | 45.1 → **66.4 %** | 58.2 → 81.1 % | 66.1 → **77.6 %** | 50.8 → **69.7 %** | 41.7 → **16.7 %** |
| JEE Main (98; 48) | 87.8 → **86.7 %** | 58.2 → **70.4 %** | 72.4 → 85.7 % | 70.5 → **82.4 %** | 62.2 → **69.4 %** | 12.5 → **6.2 %** |
| NEET (103; 43) | 83.5 → **81.6 %** | 55.3 → **70.9 %** | 68.0 → 80.6 % | 73.3 → **87.5 %** | 58.3 → **54.4 %** | 14.0 → **0.0 %** |

Blind v2 (evaluated once before, at M7; a regression check now):

| Track (n; not-taught n) | Subject top-1 | Chapter top-1 | Precision when confident | Coverage | Not-taught placed confidently |
|---|---|---|---|---|---|
| CBSE (112; 8) | 71.4 → 84.8 % | 45.5 → 72.3 % | 72.5 → 85.9 % | 45.5 → 69.6 % | 37.5 → 25.0 % |
| JEE Main (89; 31) | 85.4 → 87.6 % | 51.7 → 75.3 % | 70.2 → 87.7 % | 52.8 → 73.0 % | 6.5 → 16.1 % |
| NEET (91; 29) | 91.2 → 89.0 % | 58.2 → 76.9 % | 70.8 → 90.2 % | 52.7 → 67.0 % | 17.2 → 17.2 % |

**Against the targets** (subject ≥ 95 %, chapter ≥ 85 %, precision when
confident ≥ 95 %, coverage ≥ 60 %, not-taught confident ≤ 5 %), on blind v3:

- Chapter top-1 rose 12–21 points and precision when confident 12–14 points,
  but **no track meets the chapter, precision or subject targets**.
- Coverage meets 60 % for CBSE and JEE Main, not NEET (54.4 %).
- Not-taught: NEET meets it (0 of 43); JEE Main is close (3 of 48); CBSE
  does not (4 of 24). On v2, JEE Main got worse (2 → 5 of 31).
- Subject accuracy did not improve for JEE Main or NEET.
- The gap between development (90 %) and blind (66–71 %) chapter accuracy
  shows the cards still carry vocabulary fitted to what was seen. The
  classifier is **Tested**, better than before, and **not accurate enough**
  for unreviewed placement; engine classifications stay suggestions that a
  human confirms (unchanged rule).

**Next.** As authorised, an ADR for a free locally running embedding model is
prepared (ADR-028, Proposed) and the dependency is **not** added. The
measured weak points it would address are paraphrase and everyday wording
(top-3 is 81–86 % but top-1 66–71 %). Any further card change needs a new
blind set (v4) for its evaluation, because v3 is now spent for tuning
decisions.
