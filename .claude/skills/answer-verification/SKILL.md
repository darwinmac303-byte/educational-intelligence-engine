---
name: answer-verification
description: Verifying mathematical and scientific answers by computation rather than trust - the EIE engine verifier (numeric with tolerance, units and dimensions, integer rounding, symbolic equivalence, MCQ consistency), reference-solution checks, independent re-solve and how to report outcomes. Use when checking an answer key, a model's answer, a solution, or verifier code.
---

# Mathematical and scientific answer verification

CLAUDE.md §5.6: numerical answers are verified by computation where possible,
never from model confidence. Engine code: `src/server/engine/` (`verify.ts`,
`solve.ts`, `units.ts`, `symbolic.ts`, `consistency.ts`); offline twin in
`eval/eie_eval/verifier/` (SymPy, Pint).

## Quick check from the command line

```bash
node scripts/dev/verify-answer.ts '{
  "key": {"type":"numerical","value":34.64,"unit":"m","tolerance":{"rel":0.01}},
  "solution": {"parameters":{"u":20,"theta":30,"g":10},
               "steps":[{"name":"R","expr":"u^2 * sin(rad(2*theta)) / g","unit":"m"}],
               "answer":"R"},
  "answers": ["34.6 m", "3464 cm", "35"],
  "requireUnit": true
}'
```

`reference_solution.confidence`: `verified` (key matches computation),
`key_mismatch` (exit 1: the key or the solution is wrong), `unverified` (could
not compute). Each answer: `correct | incorrect | unparseable | not_checkable`.

## Procedure for one item

1. **Solve independently first**, without looking at the key; write the
   machine-checkable form (parameters + steps, or an expression).
2. Run it through the verifier against the stored key.
3. Check physics/chemistry sanity separately: dimensions, sign, order of
   magnitude, limiting cases (θ→0, m→∞), physical bounds (v < c, 0 ≤ p ≤ 1,
   pH range, mass conservation, balanced equations).
4. MCQ: compute each option's value or truth; exactly one must match (single) or
   the set must match (multi). `checkOptionConsistency` does this for numeric options.
5. Tolerance: use the item's stated tolerance; default 1 % relative. Integer-type
   answers round half away from zero. Do not widen tolerance to make a key pass.
6. Model output uses `requireUnit: true`: a bare number for a unit-bearing key is
   `not_checkable`, never assumed correct.

## Reporting

For each item report: item code, your independent answer with working, verifier
outcome, sanity checks, verdict (`verified` / `key_wrong` / `ambiguous` /
`not_computable`), confidence and the evidence. Never mark an item verified on
reasoning alone when a computation was possible; never say "probably correct".
Biology and factual chemistry are verified against cited approved sources, not
computation; without a citation the verdict is `unverified`.
