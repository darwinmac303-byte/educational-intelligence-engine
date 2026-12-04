# Formula and answer verification architecture (ADR-032, for decision)

**Status: Proposed. Not accepted.** ADR-032 stays Proposed until the owner
accepts it (owner, 2026-12-04). This document describes the whole
verification design: what exists in code today (marked **Exists**), and
what is proposed (marked **Proposed**). Nothing marked Proposed is built.

## 1. What "verified" may mean

Three statements must never be confused:

| Statement | Who can make it | What it means |
|---|---|---|
| **Computation verified** (EIE-04 verdict `verified`) | The engine | The solution graph is internally consistent: every value recomputes, the formulas hold, units and domains check, the givens are in the question and the answer is what the engine thinks was asked. It does **not** mean the question was read correctly |
| **Release verified** (Proposed) | The engine, under gates the owner sets | Computation verified, **and** every formula used is cleared (§5), **and** every Knowledge Layer entry used is approved, **and** the end-to-end gate is met on a human-reviewed held-out set |
| **Correct** | Only people, through review and adjudication | A human-reviewed key agrees |

A student is told an answer is correct only when it is release verified.
An answer that is not is never shown as correct; when it is shown at all
(for example to a reviewer) it is labelled unverified.

**Why the distinction matters.** In P1-M4 to P1-M8, seven independent
reviews found natural wording where the pipeline read the question wrongly
(whose mass, which radius, net or single force, angular or ordinary
frequency) and EIE-04 still said "verified", because the wrong reading was
computed consistently. Computation checks cannot catch a wrong reading
that is consistently computed. Only human-reviewed evaluation measures how
often that happens.

## 2. Where verification sits

```
question text
   │
   ▼
EIE-01 read ──► EIE-03 solve ──► EIE-04 verify ──► release check ──► student
 (format,        (solution        (independent        (formulas        (correct only
  quantities,     graph from       checks, own         cleared,         if release
  target)         Knowledge        reading of          entries          verified)
                  Layer formulas)  the target)         approved,
                                                       gate met)
                                       │
                                       ▼
                                 EIE-05 explain (only from a verified graph)
```

**Exists:** EIE-01, EIE-03, EIE-04 and EIE-05 as shown; the rule that an
answer may be shown as correct only with a `verified` verdict that has at
least two passing checks by different methods and no failing check
(`src/server/engine/qr/invariants.ts`).
**Proposed:** the release check box.

## 3. Verification methods

### 3.1 Numerical verification

| Check | Status | What it does | What it catches | What it misses |
|---|---|---|---|---|
| Re-computation | Exists (EIE-04 check 1) | Recomputes every node with its own evaluator (no code shared with the solver), re-reading constants from the Knowledge Layer and re-solving rearranged formulas (unique root in the domain) | Arithmetic slips, wrong constants, wrong root | A formula that does not apply |
| Back-substitution | Exists (check 2) | Puts the computed values back into the Knowledge Layer formula itself | Rearrangement errors | Same as above |
| Answer comparison | Exists (`src/server/engine/verify.ts`) | Compares an answer with a key: numbers within a relative tolerance, integers with the exam's rounding, MCQ letters, units by dimension | Wrong values against a known key | Needs a key |

### 3.2 Dimensional and unit verification

| Check | Status | What it does |
|---|---|---|
| Units and dimensions | Exists (check 3) | Every node's dimension vector must agree with its formula variable; the answer's dimension and scale must match the asked unit |
| Asked unit | Exists (EIE-01 target unit, check 6) | When the question asks "in kJ" or "(in cm)", the answer must be in that unit's scale |
| Unit-less answers | Proposed | When the question names no unit and the quantity is dimensional, the answer is at most unverified (today it can verify in SI) |

Dimension checks catch a large class of slips (a missing square, a
mass used as a weight) but not a dimensionally correct wrong quantity
(a radius used for a diameter).

### 3.3 Domain and validity verification

| Check | Status | What it does |
|---|---|---|
| Formula domains | Exists (check 4) | Each Knowledge Layer formula carries validity conditions (positivity, non-relativistic speed, small angle where stated); a value outside fails |
| Physical bounds | Exists in part (no speed reaching c) | Proposed: per-quantity bounds from the Knowledge Layer (probabilities in [0, 1], efficiency ≤ 1, absolute temperature > 0, concentrations ≥ 0) |
| Given provenance | Exists (check 5) | Each given value must be stated in the question and not contradicted by EIE-01 |
| Target match | Exists (check 6) | EIE-04's own reading of what is asked must fit the answer node |
| Plain-vocabulary rule | Exists (`eie-04/5` onward) | A graph is verified only when the question's wording, once the stated quantities are removed, lies in a closed vocabulary; anything outside stays unverified |
| Formula clearance | Exists for the 19 P1-M8 formulas (ADR-032 today); proposed for all (§5) | A graph that uses a formula not cleared is at most unverified |

### 3.4 Symbolic verification (expression answers)

| Check | Status | What it does |
|---|---|---|
| Random-point identity testing | Exists (`src/server/engine/symbolic.ts`) | Two expressions are equal as functions if they agree at many random points in a domain; too few usable points gives "undetermined", never a guess |
| Self-checked calculus | Exists (`src/server/engine/cas/`, `eie-cas/3`) | Derivatives and antiderivatives are checked by differentiating back; integrals, limits and roots are cross-checked numerically (two quadrature rules and a pole scan, two limit sequences, back-substitution) |
| Two-method rule for expressions | Proposed | An expression answer is verified only when symbolic simplification of the difference and random-point testing **both** say equal; if they disagree, unverified and logged as an engine defect |
| Domain-aware sampling | Proposed | Sample inside the domain the question states (for example x > 0), and in every branch the expression has (so √(x²) and x are not judged equal because only positive points were tried) |

ADR-029 (external symbolic library) is a separate decision and stays as
the owner set it: in-house first; nerdamer-prime only as a gated fallback
after a fresh comparison on a human-reviewed set.

### 3.5 Independent verification methods

Checks that share the solver's reading of the question cannot catch a
misreading. Independence is therefore built in at four levels:

| Level | Status | How it is independent |
|---|---|---|
| Separate code | Exists | EIE-04 has its own evaluator, root scan and target reading, sharing no code with EIE-03 |
| Second solution path | Proposed | Where the Knowledge Layer has two different formula chains to the same target (energy conservation versus kinematics), solve both; verified only if they agree |
| Limiting-case and sanity checks | Proposed | Per formula, cases the answer must satisfy (as a mass → 0, as an angle → 90°), and order-of-magnitude bounds; a violation refutes |
| MCQ consistency | Exists (`src/server/engine/consistency.ts`) | Every option must be machine-readable and exactly one may match the computed value; otherwise the check cannot verify |
| Human blind solve | Tooling implemented and tested on synthetic data only (`docs/reviewers/INFRASTRUCTURE.md`); no reviewer appointed, no item solved yet | Two appointed reviewers solve evaluation items without the key; disagreements are adjudicated by computation or a cited source. This is the only check that measures reading errors |

### 3.6 Subject-specific verification

| Subject | Status | Method |
|---|---|---|
| Physics | Exists | Everything above |
| Mathematics | Exists in part | Numeric and symbolic answers as above; proofs are never machine-verified and are never shown as correct |
| Chemistry | Proposed | Atom and charge balance of equations by linear algebra; stoichiometry and equilibrium by recomputation; atomic weights from approved entries, with question-stated values winning |
| Biology | Proposed | No computation: an answer is supported only by an approved fact card it cites; without one it is unverified. A factual claim is never "verified" by a model's confidence |

## 4. Uncertainty

**Proposed policy:**

1. **Exact values stay exact.** SI-defined constants and stated integers
   are never rounded inside a computation.
2. **Tolerance comes from the question, not a fixed number.** The tolerance
   for comparing a computed answer with a key is the largest of: the
   rounding implied by the significant figures of the givens, the relative
   uncertainty of any measured constant used, the exam's answer format
   (integer, two decimals, nearest option) and floating-point error.
   Today `verify.ts` uses a fixed relative tolerance per key, and EIE-04
   uses 1e-9 internally for recomputation (which is right for internal
   consistency and stays).
3. **Stated approximations win.** "Take g = 10 m/s²" is data; the engine
   must use it, and an answer computed with 9.80665 instead is wrong, not
   close.
4. **Ambiguity is uncertainty too.** When EIE-01 has several readings of a
   number, every reading must give the same answer, or the engine
   abstains (exists). When a value had to be chosen by fit with one
   formula, the graph is never verified (exists, P1-M8).
5. **Two options inside the tolerance** make an MCQ answer unverified
   (exists).

## 5. Formula clearance (ADR-032)

**ADR-032 today (Proposed):** the 19 formulas added in P1-M8 are "not yet
cleared": a graph that uses one is at most unverified. A formula leaves the
list only after a human-reviewed held-out evaluation of questions that use
it meets the EIE-04 gate.

**Proposed extension:** every formula, old or new, has a clearance state:

| State | Meaning | Effect |
|---|---|---|
| `not_cleared` | Default for every formula, including the 16 pilot formulas from P1-M3 | Usable in development; never release verified |
| `cleared` | A human-reviewed held-out evaluation met the gate, with enough exposure for this formula (below) | Can be release verified |
| `withdrawn` | A confirmed wrong answer traced to this formula's use | Never verified until re-cleared |

**How much evidence clears one formula** is a decision for the owner,
because a per-formula 1 % bound is not affordable:

| Option | Rule | Cost | Strength |
|---|---|---|---|
| A. Per-formula gate | Each formula has its own ≥ 299 answered items with 0 wrong | About 35 × 300 items: not feasible | Strongest |
| **B. Set gate plus exposure (recommended)** | The held-out set as a whole meets the EIE-03 and EIE-04 gates, **and** each formula to be cleared appears in at least 10 answered items with none wrong, with at least 2 different wordings | The ~600-item set already planned, with authoring that covers each formula | The 1 % bound holds for the set; each formula has been seen working in varied wording, which catches gross misreadings but cannot bound a rare per-formula error |
| C. Set gate only | Every formula used in a passing set is cleared | Cheapest | A formula seen once could be cleared |

## 6. Disagreement handling

| Disagreement | Rule | Status |
|---|---|---|
| Solver and verifier | Any failing check makes the verdict `refuted`; the answer is never shown | Exists |
| Two verification methods (symbolic says equal, numeric does not) | Unverified, and logged as an engine defect to investigate | Proposed |
| Two solution paths | Unverified if they disagree; refuted if one is a cleared formula chain and the other is too | Proposed |
| Two readings of the question | Abstain unless every reading gives the same answer | Exists |
| Engine and a reviewed key, in evaluation | The item goes to adjudication; the reviewed key wins unless the adjudicator finds it wrong by computation or a cited source | Proposed (the review store adjudicates reviewer disagreements only; it does not run the engine) |
| Two reviewers | Adjudication by computation or a cited source, never by vote; Knowledge Layer entries only by the owner | Tooling implemented and tested on synthetic data only; no reviewer appointed |
| Engine and a student report after release | The item is reopened, the formula's clearance is suspended until the cause is known | Proposed (needs the platform's report button) |

## 7. Failure cases

Known ways verification fails, and the defence against each:

| Failure | Example | Defence | Residual risk |
|---|---|---|---|
| Misreading, consistently computed | "A 2 kg block on a 5 kg cart": the block's mass used for the cart | Plain-vocabulary rule, target match, formula clearance, human evaluation | **The main residual risk.** Measured only by human-reviewed held-out sets |
| Wrong formula applies | A constant-acceleration formula for a varying force | Validity conditions, clearance | Conditions not written down |
| Sign and direction | Deceleration given as a positive number | Sign inferred from wording stays unverified | New phrasings |
| Units | °C reading versus change; "in cm" | Dimension checks, asked unit | Answers without a stated unit (§3.2) |
| Constants | g = 10 stated but 9.80665 used | Givens provenance; stated values win | Implicit conventions a track assumes without stating |
| Multiple roots | A quadratic with two positive roots | Unique root in the domain, or abstain | Domains missing from the formula |
| Symbolic false equality | √(x²) versus x on positive samples only | Proposed domain-aware sampling and the two-method rule | Expressions equal on all sampled branches but not everywhere |
| Numerical false agreement | Two wrong paths that agree by coincidence | Different methods, limiting cases | Low but non-zero |
| Common-mode error | Solver and verifier read the same wrong Knowledge Layer entry | Two human reviews per entry; approved entries only for release | An entry error both reviewers miss |
| Rounding and significant figures | Key 2.0, answer 1.96 | Tolerance from the question (§4) | Exams with unusual rounding rules |
| Ambiguous question | Two defensible answers | Reviewers' "one defensible answer" check; abstention | Ambiguity nobody noticed |
| Verifier bug | A check that passes too easily | Mutation harness (17 planted error kinds), independent code review | Planted errors are designed by the verifier's author, so their catch rate is not evidence |

## 8. How the design is measured

- **EIE-04 gate (provisional):** catch ≥ 99 % of wrong solutions and false
  alarms ≤ 2 % of correct ones, on a human-reviewed held-out set, with the
  natural wrong answers the pipeline produces counted, not only planted
  ones. Sample sizes: `docs/reviewers/WORKLOAD.md` §2.
- **End-to-end gate:** unverified answers shown as correct = 0.
- **Per method:** each check's contribution is reported (which errors only
  it caught), so a method that catches nothing can be questioned.

## 9. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| V-1 | Accept ADR-032 (19 formulas not cleared until evaluated) | Accept |
| V-2 | Extend clearance to every formula, with the three states in §5 | Accept |
| V-3 | Evidence to clear a formula (§5 options A, B, C) | B |
| V-4 | Release verified needs: computation verified, formulas cleared, entries approved, end-to-end gate met (§1) | Accept |
| V-5 | Tolerance policy from the question (§4) | Accept |
| V-6 | Two-method rule for expression answers (§3.4) | Accept |
| V-7 | Biology answers supported only by approved fact cards (§3.6) | Accept |

**Consequences of accepting.** A clearance field per formula (Knowledge
Layer schema change, migration and seed), a release check that reads it,
and the proposed checks in §3 built one by one, each with tests and
measured against the development sets. Verified coverage on the
development sets stays at its current level until formulas are cleared.
Nothing reaches students sooner; several things reach them later.

**Consequences of not accepting.** EIE-04 keeps the current per-review
rules, which did not converge in seven rounds; "verified" would keep
depending on whichever natural wordings reviewers happened to try.
