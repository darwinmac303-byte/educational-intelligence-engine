# EIE-01 parsing conventions: 14 questions for the owner

**Status: for decision. None is ruled.** The owner decides each one.
Appointed reviewers may give technical assessments; they do not decide.
Nothing in the parser or the development set changes until the owner
rules (owner, 2026-12-04).

**Why it matters.** EIE-01 reads a question's format, the quantities
given as data and what is asked. Its release gate (format ≥ 98 %, quantity
F1 ≥ 95 %) compares the parser with human labels. If the parser and the
labellers follow different rules, the gate measures the disagreement, not
the parser. Blind v2's quantity F1 (90.9 %) is likely held down by
question 7 below; that is a hypothesis, because blind items are not
inspected.

**How to read each entry.** The example is a synthetic question written for
this document; it is not from any blind or held-out set. "Parser today" is
what `eie-01/4` returned for that example on 2026-12-04. "Committed
convention" is `docs/phase1/EIE-01_ANNOTATION.md` as it stands. Option A is
the recommendation unless stated otherwise.

## 0. The cross-cutting choice

Every ruling below leans on one principle, and the rulings should follow
the same one.

| | P1: text rule (recommended) | P2: solution rule |
|---|---|---|
| Rule | A quantity is a number stated as data in the stem, by explicit text rules (include lists and exclude lists) | A number is a quantity if a correct solution needs it; a number that only names or labels something is not |
| Matches the committed convention | Yes ("what a careful teacher reads from the question text alone, without solving it") | No: annotators must solve to label |
| Reviewer agreement | Higher: mechanical | Lower: two reviewers may solve differently |
| Serves the solver | Partly: values the solver needs from lists, claims or mathematical objects are read by separate, unscored fields | Directly |
| Example where they differ | `A is a 3 × 3 matrix with det A = 5. Find det(2A).` P1: 3 and 3 are inside a mathematical object, not quantities | P2: 3 is a quantity, because det(2A) = 2³ × det A needs it |

The Phase 1 closure document proposed P2. Working through the examples
below changed the recommendation to **P1**: P2 contradicts the committed
"without solving" rule, makes the label depend on the labeller's method,
and on the matrix example contradicts the closure's own default ("matrix
orders are not quantities"). Under P1, numbers the solver needs but the
gate does not score can be read into separate fields later.

## 1. "Which … is/are" with coded single-answer options

- **Example.** "Consider the statements. (A) Mass is conserved. (B) Charge
  is conserved. (C) Energy is quantised in all systems. Which of the
  statements given above is/are correct?" Options: (A) A and B only, (B) A
  only, (C) B and C only, (D) A, B and C.
- **Committed convention.** "Which of the following is/are" → `mcq_multi`.
- **Parser today.** `mcq_multi`.
- **Options.**
  - A. `mcq_single` when every option is a coded combination ("A and B
    only"): the student chooses exactly one option, whatever "is/are" says.
  - B. `mcq_multi` whenever the text says "is/are" (committed, current).
  - C. A new format, `coded_combination`.
- **Consequences.** A: format follows how the answer is marked; JEE Main
  and NEET statement questions are single-choice. One parser rule (detect
  coded option texts) and dev-set label changes. B: such questions would be
  marked with multi-correct logic if the format drove marking, which would
  be wrong. C: precise, but a schema change and a ninth format every
  consumer must handle.
- **Reviewer input wanted.** Whether any track uses coded options with
  more than one correct choice.

## 2. Numbers inside list or statement entries

- **Example.** "Match List-I with List-II. List-I: (A) 2 kg at 3 m/s
  (B) 1 kg at 4 m/s. List-II: (I) 9 J (II) 8 J."
- **Committed convention.** Quantities are data in the stem, not in the
  options; list labels are excluded; list contents are not addressed. The
  development set leaves list contents out.
- **Parser today.** Reads all six values (2 kg, 3 m/s, 1 kg, 4 m/s, 9 J,
  8 J). The parser and the dev-set labels disagree today.
- **Options.**
  - A. Not stem quantities: list and statement entries are candidates to
    judge, like options.
  - B. Stem quantities.
  - C. Read into a separate, unscored field (`listValues`) for the solver.
- **Consequences.** A: one parser change (stop reading inside list
  entries); scored labels stay as the dev set has them. B: list-heavy
  items dominate quantity F1. C: adds a field; can follow A later.
- **Reviewer input wanted.** None beyond agreement that the rule is
  workable.

## 3. Counts without the word "integer"

- **Example.** "Find the number of structural isomers of C4H10."
- **Committed convention.** `numerical` unless the text says the answer
  is an integer.
- **Parser today.** `numerical`.
- **Options.**
  - A. `numerical`, with a flag "whole-number answer expected".
  - B. `integer`.
  - C. `numerical`, no flag (committed).
- **Consequences.** A: keeps the format rule textual, and gives the
  verifier a sanity check (a count must be a whole number). B: the format
  would depend on meaning, not text, which lowers agreement. C: loses a
  cheap check.
- **Reviewer input wanted.** Common count phrasings to recognise.

## 4. Ordinals, counts without units, per-event rates

- **Examples.** "In an arithmetic progression with first term 3 and common
  difference 4, find the 10th term." "A coil of 200 turns has an area of
  0.01 m² in a field of 0.5 T." "The heart beats 72 times per minute."
- **Committed convention.** Ordinals excluded; numbers written as words
  excluded; a pure number given as data included ("3 identical cells").
- **Parser today.** First example: 3 and 4 read, "10th" not read. Second:
  0.01 m² and 0.5 T read, **200 turns missed**. Under the committed rule
  200 is a pure number given as data, so this is a parser gap, not a
  convention question.
- **Options.**
  - A. Ordinals stay excluded (they label a position); counts of things
    and per-event rates are quantities (200, unit 1; 72, unit 1/min).
  - B. Ordinals are quantities too when they are the index asked about.
  - C. Committed rule unchanged, and no ruling on rates.
- **Consequences.** A: consistent with P1; the parser must learn
  "N turns", "N times per minute". B: needs a meaning judgement (P2).
  C: leaves rates unlabelled, so reviewers will disagree.
- **Reviewer input wanted.** Per-event rate phrasings by subject.

## 5. Fractions as written; coefficient targets

- **Examples.** "A body falls through 4/3 of the height h = 9 m." "The
  amount of NaOH is x × 10⁻² mol. Find x."
- **Committed convention.** Silent on fractions; target unit only when the
  text asks for one.
- **Parser today.** 9 m read, **4/3 not read**; target "x", no scale.
- **Options.**
  - A. A fraction written as data is one quantity (4/3, unit 1). A
    coefficient target records its scale (target unit "10⁻² mol").
  - B. Fractions are part of an expression, not quantities; the target is
    just "x".
  - C. A for fractions, B for targets.
- **Consequences.** A: the verifier can compare the engine's 0.05 mol
  with the asked x = 5 correctly; parser and unit changes. B: an engine
  answer in mol would be compared with x without the scale, a source of
  false "wrong" results.
- **Reviewer input wanted.** Other scale phrasings ("in units of
  10⁻³ kg").

## 6. Units the parser cannot read yet (kΩ, mmol, S, Å, mmHg, Bq, kWh)

- **Example.** "A 2 kΩ resistor carries 3 mA. Find the voltage in V."
- **Committed convention.** Units as written, in the engine's unit syntax.
- **Parser today.** 3 mA read, **2 kΩ missed**.
- **Options.**
  - A. Add all seven to the unit table, with SI conversions.
  - B. Add only units in the current syllabi.
- **Consequences.** A: engineering work only, no labelling change. B: the
  same, after a syllabus check. Either way it is not a convention
  question; it is listed because P1-M2 listed it.
- **Reviewer input wanted.** Other units seen in their tracks.

## 7. Numbers inside mathematical objects

- **Examples.** "Find the distance of the point (3, 4) from the origin."
  "A is a 3 × 3 matrix with det A = 5. Find det(2A)."
- **Committed convention.** Numbers inside the expression that is the
  object of the question are excluded. Coordinates, set elements, vector
  components, intervals, limits and matrix orders are not addressed; the
  development set labels matrix orders as data.
- **Parser today.** Reads 3 and 4 as quantities; reads 3, 3 and 5.
- **Options.**
  - A. Every number inside a mathematical object (point, set, vector,
    interval, limit, matrix order) is part of that object, not a
    quantity. An explicit assignment ("det A = 5") stays a quantity.
  - B. P2: a quantity if the solution computes with it. Here 3, 4 and the
    matrix order 3 are all quantities.
  - C. All are quantities (close to the parser today).
- **Consequences.** A: mechanical, consistent with P1; changes the parser
  and reverses the dev set's matrix-order labels; likely raises
  JEE Advanced precision (hypothesis). B: needs solving; reviewers will
  differ on what "the solution uses". C: many numbers in mathematics
  questions become quantities that no solver binds.
- **Reviewer input wanted.** The mathematics reviewers' list of object
  types, since this is the most likely cause of the blind v2 drop.

## 8. Equations as constraints; values in a condition

- **Example.** "The sum of the coefficients of p(x) = ax² + bx + 1 is 4
  and p(1) = 4. If a = 2, find b."
- **Committed convention.** An assignment of a value to a symbol is a
  quantity (`x = 2`); expressions that are the object are excluded.
- **Parser today.** Reads a = 2 only.
- **Options.**
  - A. Only explicit symbol assignments are quantities. Conditions and
    equations are constraints: not scored now, read into a separate field
    later.
  - B. The value in a condition ("is 4", "p(1) = 4") is a quantity.
  - C. Neither is ever read.
- **Consequences.** A: matches the parser today; a later `constraints`
  field serves the solver. B: "4" with no symbol is hard to bind and to
  agree on. C: the solver can never use conditions.

## 9. Numbers inside claims being judged

- **Example.** "Assertion (A): A body of mass 2 kg moving at 3 m/s has
  kinetic energy 9 J. Reason (R): KE = mv²/2."
- **Committed convention.** Not addressed.
- **Parser today.** Reads 2 kg, 3 m/s and 9 J, and also a bare 2 from
  mv²/2 (a fourth, spurious quantity).
- **Options.**
  - A. Not stem quantities: they are part of a claim (same rule as 2).
  - B. Quantities: the solver needs them to check the claim.
  - C. Separate unscored field (`claimValues`).
- **Consequences.** A: consistent with question 2; a parser change.
  B: inconsistent with question 2 unless that also becomes B.
  C: can follow A.

## 10. Percentage rates per annum

- **Example.** "A sum of Rs 10000 is invested at 8 % per annum compound
  interest. Find the amount after 2 years."
- **Committed convention.** `%` for percent.
- **Parser today.** 10000 (unit 1), 8 % ("per annum" dropped), 2 yr.
- **Options.**
  - A. One quantity, unit "%/year".
  - B. 8 % and a separate period.
  - C. 8 % only (today).
- **Consequences.** A: a unit-table addition; the compounding period
  ("compounded half-yearly") becomes readable. C: the rate's period is
  lost.
- **Also noticed.** Currency ("Rs 10000") is read as a pure number. A
  ruling on currency as a unit (`INR`) is worth adding.

## 11. Ranges of temperature differences

- **Example.** "When the temperature difference is between 10 °C and
  30 °C, the rate of cooling of a body at 60 °C in 20 °C surroundings is
  2 °C/min."
- **Committed convention.** °C is `degC` for a reading and `K` for a
  change; inside a compound unit °C is an interval (`J g⁻¹ °C⁻¹`).
- **Parser today.** 10 and 30 read as readings (degC). **2 °C/min read as
  "2 degC"**, losing "/min". The second is a parser defect under the
  committed rule (it should be 2 K/min); it does not need a ruling.
- **Options.**
  - A. Two quantities (the bounds), in K, because they are differences.
  - B. Two quantities in degC.
  - C. One range quantity.
- **Consequences.** A: follows the committed reading/change rule. B: a
  difference read as a reading gives a wrong SI value (283 K instead of
  10 K). C: a schema change.

## 12. Products of constants

- **Example.** "Take h × c = 1240 eV nm."
- **Committed convention.** Not addressed.
- **Parser today.** One quantity, 1240 eV·nm.
- **Options.**
  - A. One quantity with the compound unit (today).
  - B. Split into h and c.
- **Consequences.** A: the solver must recognise hc as a product
  constant. B: impossible, since the individual values are not stated.

## 13. "Derive an expression for … in terms of …"

- **Example.** "Derive an expression for the time period of a simple
  pendulum of length l in terms of l and g."
- **Committed convention.** Contradictory: format `expression` covers "a
  formula in terms of given symbols", and target `proof` covers "derive".
- **Parser today.** `subjective`, target `proof`.
- **Options.**
  - A. Format `subjective`, target `expression`: a derivation is marked
    for its steps, and its end result is a checkable expression.
  - B. Format `expression`, target `expression`.
  - C. Format `subjective`, target `proof` (today).
- **Consequences.** A: keeps CBSE step marking visible and lets the
  verifier check the final expression; one parser rule. B: a student
  shown only the final formula would lose the derivation that earns the
  marks. C: the final expression is never checked.

## 14. A symbol declared an integer

- **Example.** "k is a non-negative integer such that 2ᵏ = 32. Find k."
- **Committed convention.** `integer` when the answer is stated to be an
  integer.
- **Parser today.** `integer`, because the declared symbol is the target.
- **Options.**
  - A. `integer` only when the declared symbol is the target (today).
  - B. `integer` whenever any symbol is declared an integer.
  - C. `numerical` unless the text says "the answer is an integer".
- **Consequences.** A: matches the text. B: wrong when another symbol is
  declared ("n is an integer; find the sum"). C: misses a clear
  statement.

## What happens after the owner rules

1. The rulings are written into `EIE-01_ANNOTATION.md`.
2. The development-set labels are updated to match.
3. The parser is changed to follow them (and the three parser defects
   found here, 200 turns, 2 kΩ and 2 °C/min, are fixed whatever the
   rulings).
4. A new human-reviewed blind set is labelled under the ruled convention
   and the frozen parser is run once.

Until then, reviewers label under the committed convention and flag items
they find uncertain (`docs/reviewers/BLIND_REVIEW_INSTRUCTIONS.md`).
