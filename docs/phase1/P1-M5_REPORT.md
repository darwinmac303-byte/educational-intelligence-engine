# P1-M5 report: EIE-05 explanations from solution graphs

Date: 2026-12-03. Milestone P1-M5 of `docs/PHASE1_APPROVAL.md` §5.

**Status: Implemented, tested (engineering).** The EIE-05 release gate is
faithfulness 100 % and reviewer acceptance ≥ 90 % (`PHASE1_APPROVAL.md` §2).
It is **not met**:
- faithfulness is measured only on development sets written by agents;
- no human has rated any explanation, because there are no reviewers yet.

Every explanation is marked `authoritative: false`. No product route shows one.

## What was built

| Part | Where |
|---|---|
| Composer `eie-05/1`: a step-by-step explanation from a verified solution graph, built from deterministic templates over the graph and the Knowledge Layer. No language model is used (G-2 is pending). | `src/server/engine/explain/compose.ts` |
| Faithfulness checker `eie-05-faith/2`, written separately from the composer and sharing no code with it | `explain/faithfulness.ts` |
| Mutation harness: 12 kinds of planted unfaithfulness | `explain/mutate.ts` |
| Evaluation script (development sets only; blind and held-out sets are refused) | `scripts/evaluate-explanations.ts` (`npm run eval:explanations`) |
| 8 tests, including the independent review's escapes as regressions | `explain/explain.test.ts` |

### The explanation

The composer writes one step per graph node, in graph order. Each step cites the nodes it explains, and its first cited node is the node it introduces.

- **Given:** "Given acceleration: a = 2 m/s^2."
- **Constant:** "Take the standard acceleration of gravity: g = 9.807 m/s^2."
- **Formula:**
  - The formula's name and its law, exactly as the Knowledge Layer states it.
  - The values substituted, ending with the result and the node's unit.
  - A value raised to a power is bracketed ("(10)^2"), as is a value after a unary minus ("-(3)").
  - A formula solved for one of its inputs lists the known values, then states the result.
- **Answer:** "So the displacement is 25 m."
- **Misconceptions:** corrections from Knowledge Layer misconceptions linked to a formula the graph uses.

The composer refuses three things:
- an unverified or refuted solution;
- graphs with lookup steps;
- graphs with compute steps.

The QR invariants also reject an explanation on an unverified solution.

### Faithfulness

The checker (`eie-05-faith/2`) is a strict grammar. A step passes only if
its **whole text** is one of five sentence forms (given, constant,
substituted formula, solved formula, answer) and every part checks out:

- **Citations:** a step cites exactly the node it introduces and that
  node's graph inputs.
- **Coverage and order:** every given, constant, formula and the answer is
  introduced exactly once, after its graph inputs (taken from the graph,
  not from what the step chooses to cite). No step may be empty or
  repeated, and the last step reports the answer.
- **Values and units:** every stated value equals the node's value to the
  precision written, and within 4 significant figures, so extra digits
  and coarser roundings fail. Signs count. The unit must be the node's
  unit, spelled the same way.
- **Laws and names:** the formula law must match the Knowledge Layer text,
  and the formula and constant names must be the cited ones.
- **Substitutions:** the written working must have the structure of the
  node's own expression: the same operators, functions and literals in
  the same places, and in each input's place, that input's value.
  Values in the wrong places, a changed exponent, or sin for cos all fail.
- **Meanings:** must be meanings of the step's own node, taken from the
  formulas this graph uses.
- **Misconceptions:** must be the Knowledge Layer's own text, for a
  formula the graph uses.
- **Characters:** only ASCII, "×" and characters the Knowledge Layer's
  names use. A look-alike minus or a superscript fails.

Anything else fails, rather than being skipped. That includes free prose,
negations, e-notation, numbers in words, numbers attached to letters, and
other unit spellings. A future model composer would be held to the same
forms.

Faithful means **traceable, not good**. A faithful explanation can still be
unclear, too terse, or pitched at the wrong level. Only human reviewers can
judge that.

### Independent review

An independent reviewer (a different agent, not the author) tried about
100 hand-written unfaithful edits against the first checker version,
`eie-05-faith/1`. About 40 were accepted. The first version only
pattern-matched the composer's own wording and skipped everything else, so
these got through:

- misconceptions were never checked;
- the substituted working was not checked against the law, so values could
  be in the wrong places and the arithmetic could still "equal" the right
  answer;
- laws were checked only after "Use …";
- e-notation and free-text claims were not read at all;
- coverage and order could be gamed with empty or misleading steps;
- a Unicode minus sign was ignored;
- extra digits were tolerated.

Version 2 rewrote the checker as the strict grammar above. The review's
escapes are now regression tests (`explain.test.ts`), and every one of
them fails. The planted mutation kinds only plant errors in the composer's
own format, which is why version 1 caught all of them. That is a lesson
for reading the catch rate below.

A second round on version 2 found one more escape: a value below 10^-12
(an electron's mass, Planck's constant) could be written as 0. It found
no false rejections across 892 composed explanations from all 16
formulas, using random values. Zero now agrees only with zero, and that
case is a regression test. The other findings are also fixed:
- a "-0" or a leading zero is no longer accepted;
- an `authoritative: true` explanation is rejected;
- a node's meanings come only from the formulas it takes part in.

## Results (development sets, `eval/engine/results/explanations-dev-eie-05-1.json`)

Run on `solver-dev-v1` and `verifier-dev-v1`, which were used for tuning, so these results are not evidence:
- 69 verified graphs were found, and 69 explanations were composed.
- **69 of 69 were faithful.**
- These are the results with `eie-05-faith/2`.
- Planted unfaithfulness: **2588 of 2588 caught**.

| Kind | Planted | Caught |
|---|---|---|
| `number_changed` | 379 | 379 |
| `number_sign_flipped` | 448 | 448 |
| `answer_value_changed` | 69 | 69 |
| `unit_swapped` | 327 | 327 |
| `step_dropped` | 255 | 255 |
| `steps_reordered` | 69 | 69 |
| `citation_wrong` | 324 | 324 |
| `formula_name_swapped` | 69 | 69 |
| `constant_name_swapped` | 1 | 1 |
| `symbol_renamed` | 255 | 255 |
| `meaning_swapped` | 323 | 323 |
| `claim_inserted` | 69 | 69 |

**Reading these numbers.**
- **During development.** The first checker version caught 78 % of planted errors and flagged 4 composed explanations as unfaithful. The causes were real composer bugs:
  - "10^2" read as a power of ten;
  - "-3" written for −b;
  - a broken "× 10^-11".

  The checker also missed several error kinds, such as dropped steps, reordering, and a unit swapped to that of another value. Both components were changed, and the rates above are after those changes.
- **Same author.** The planted kinds were written by the same author as the checker. As P1-M4 showed, catch rates on planted errors say little about errors nobody planted.
- **What is not covered.** Faithfulness to the graph is not correctness. If the graph misreads the question, as P1-M4's reviews showed it can, a faithful explanation faithfully explains the wrong thing. That is why only verified graphs are explained, and why "verified" is itself limited (P1-M4 report).

## Known limits

- **Templates only.** The steps are terse, and the wording is the same for every track and class. No level adaptation, no alternative method, and no answers to "why is my answer wrong" until G-2 allows a model, with this checker in front of it.
- **Coverage.** Lookup and compute steps are not explained yet.
- **Unit conversions.** These are not shown: values are stated in the units the graph holds them in. For example:
  - an angle given as 30° appears as 0.5236 rad;
  - 36 g appears as 0.036 kg.
- **Whole-number precision.** A whole number like 11190 does not show its precision.
- **Misconceptions.** Only 2 Knowledge Layer misconceptions are linked to a formula, so most explanations carry none.
- **Human ratings.** None yet. The gate's reviewer-acceptance half needs volunteer reviewers.

## Checks run

- `npm run check:quick`: PASS.
- `npx vitest run src/server/engine`: PASS.
- Integration, pgTAP and guardrail results are in the PR.

## Owner decisions requested

None new. Reviewers for explanation ratings remain the main blocker for this gate (`PHASE1_APPROVAL.md` §8).
