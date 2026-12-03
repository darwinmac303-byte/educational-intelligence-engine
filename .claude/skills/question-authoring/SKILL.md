---
name: question-authoring
description: Writing, generating and validating EIE questions - structure and schema, reference solutions the engine can execute, distractor design, unambiguity, track-specific formats, labelling AI-generated items, and the validation gates before human review. Use when creating or editing questions, fixtures or question-generation code.
---

# Question generation and validation

Design: `docs/AI_ARCHITECTURE.md` §6, `docs/CONTENT_PIPELINE.md` §3–4.
Schema: `questionInputSchema` in `src/server/questions/schemas.ts`.

## Writing a question

- One clear task; all data needed is in the stem, with units and the value of
  constants (e.g. "take g = 10 m/s²").
- Type must exist in the track's pattern (e.g. JEE Main exam mode uses
  `mcq_single` and `integer`; check the marking data before assuming).
- **Numerical/integer items carry a `solution`**: `parameters`, `steps` (named
  expressions, units), `answer`, and for MCQs `optionValues` so the engine can
  find the correct option. The build recomputes the key and fails on mismatch.
- MCQ-single has exactly one defensible answer; each distractor comes from a
  named misconception (sign error, unit slip, wrong formula) and is clearly wrong.
- Conceptual items without a computable solution are `unverified` until a human
  subject reviewer checks them; say so, do not imply they were verified.
- Map tracks explicitly (`curriculum-mapping`), never copy one track's difficulty
  to another.

## Labelling

- AI-written items are `origin: ai_generated` forever, need two human approvals by
  different people (neither the author), and are "EIE practice question", never
  "official", never with an exam name and year. Fixtures are SYNTHETIC.
- Never paste publisher or coaching-institute questions (see `content-ingestion`).

## Validation gates (all must pass before human review)

```bash
npm run data:validate                    # schema, intake checks, official-claim lint
npm run questions:seed                   # recompute keys from solutions; regenerate seed SQL
node scripts/dev/verify-answer.ts '<json>'   # spot-check one key/solution and sample answers
```

Then an independent re-solve without the key: delegate to the matching subject
agent (`physics-validator`, `chemistry-validator`, `maths-validator`,
`biology-validator`) or the `answer-key-auditor` for a batch. A disagreement is a
finding to resolve, never something to tune away.

## Generation code (Phase 6+)

Generation is spec → generate → validate → review. The generator records model,
prompt version, inputs and date; outputs go to drafts only; paid model calls need
the owner's budget approval; tests use recorded fixtures or mock providers.
