# P1-M8 report: coverage and Phase 1 checkpoint

Status: **Implemented, tested** on development data. Coverage is still
partial: the formula library and fact cards reach more chapters than
before, but not all of them. No release gate is met or measured, because
no human reviewers are appointed (`knowledge/reviewers.yaml` is empty).

## What was built

| Part | Where |
|---|---|
| 19 new draft formulas (35 in total): energy, work, power, momentum, surface gravity, circular motion, spring and pendulum periods, wave speed, electric power, capacitor charge, photon energy, de Broglie wavelength, particle count, molality, first-order half-life, arithmetic progressions | `knowledge/formulas.yaml` |
| 12 new draft biology fact cards (17 in total) in EIE's own words | `knowledge/fact-cards.yaml` |
| Solver `eie-03/7`: Planck and Avogadro constants, locality pruning of readings | `src/server/engine/solver/solver.ts` |
| Verifier `eie-04/10`: quantity kinds and plain words for the new formulas, two new contextual rules | `src/server/engine/verifier/verify.ts` |
| New development set, 30 items (24 answerable, 6 that must abstain) | `eval/engine/solver-dev-v2.yaml` |
| Regression test for the new formulas | `src/server/engine/solver/solver.test.ts` |
| Results | `eval/engine/results/*-eie-03-7.json`, `verifier-dev-eie-04-10.json`, `*-p1m8.json` |

Every new formula and fact card is a draft by `agent:claude` under the
`eie-engineering-knowledge` source. None is displayable: the owner has not
decided that licence, and no two reviewers have accepted any entry. The
`taughtIn` chapters of each entry are computed from the track's concept
cards, so an entry is never attached to a track that does not teach it.

### Formulas

Each formula gives its variables a meaning in words. The solver matches the
question's target against those meanings, so a vague meaning can bind a
value to the wrong formula. Two were caught on development data and fixed
before measurement:
- "period" alone let the pendulum formula answer a satellite's orbital
  period. Both period formulas now name their system ("of a mass on a
  spring", "of a simple pendulum"), and the satellite question abstains.
- "number of particles" was ambiguous between molecules and moles. It now
  reads "number of molecules or atoms".

### Solver: locality pruning

With more formulas, a question can have more readings (which variable each
stated number fills). One test question exceeded the 64-reading limit and
abstained. `eie-03/7` now keeps, for each ambiguous number, only the
options that share a formula with the most other stated quantities or the
target. Every remaining reading must still agree before the solver
answers, so pruning can only remove candidate readings, and the verifier
still checks the result independently.

### Verifier

The verifier only verifies questions whose words lie inside a closed
vocabulary. `eie-04/10` adds the words the new formulas need, the quantity
kinds they produce (energy, work, power, momentum, period, frequency,
wavelength, charge, half-life, molality, particle count), and two rules
that leave a solution unverified:
- molarity used for a question about water (it may need molality or
  density);
- surface gravity used for a question about a height above, or depth below,
  the surface.

## End-to-end evaluation (development data only)

All sets were written by the same agent that wrote the code, and every key
is agent-written. **None of this is evidence for a release gate.** Runs on
2026-12-04 at knowledge version `68688c56c1b33afd`.

### Solver (EIE-01 → EIE-03)

| Set | Answerable | Agree with key | Wrong | Abstained | Answered where key expects abstention |
|---|---|---|---|---|---|
| solver-dev-v1, before (`eie-03/6`) | 30 | 27 | 0 | 3 | 0 |
| solver-dev-v1, now (`eie-03/7`) | 33 | 30 | 0 | 3 | 0 |
| solver-dev-v2, now (new set) | 24 | 20 | 0 | 4 | 1 |

Three solver-dev-v1 keys changed from "abstain" to a value (d10, d12, d35),
because the library now holds the formula each one needs. Each change is
marked in the file. The new set's values were computed independently of the
engine.

On solver-dev-v2:
- **e28** (work done by a force at 60° to the motion) was answered with
  W = F·d, ignoring the angle. The verifier leaves it unverified ("60 deg not
  used"), so it is not shown as correct, but the solver should have
  abstained.
- **e08, e19, e23, e24** abstained: a speed read as an initial speed, the
  word "atoms", and two arithmetic-progression wordings the target matcher
  does not recognise.

### Verifier (EIE-04)

| Sets | Correct graphs | Verified | Unverified | Refuted (false alarm) | Planted errors | Planted errors verified |
|---|---|---|---|---|---|---|
| solver-dev-v1 + verifier-dev-v1, before (`eie-04/9`) | 72 | 69 | 3 | 0 | 1176 | 0 |
| same two sets, now (`eie-04/10`) | 75 | 70 | 5 | 0 | 1197 | 0 |
| all three sets, now | 95 | 83 | 12 | 0 | 1372 | 0 |

The extra graphs come from the newly answerable keys. The 12 unverified
correct graphs use words outside the vocabulary (for example "book",
"shelf", "motor", "bulb") or mention two substances. Leaving them
unverified is the intended behaviour. The one wrong graph (e28) is
unverified, not verified.

### Explanations (EIE-05)

83 explanations composed from the 83 verified graphs; 83 faithful; 3090 of
3090 planted unfaithful edits caught (before: 69, 69 and 2588 of 2588).
Faithfulness is not quality; no human has rated any explanation.

### Understanding (EIE-01), complexity (EIE-06), classifier (EIE-02)

- EIE-01 `eie-01/4` is unchanged: format accuracy 1.00, quantity F1 0.997
  on the 120-item development set.
- EIE-06 profiled 96 solved development items (before: 72). No expert
  ranking exists, so the gate is not measured.
- EIE-02: `node scripts/dev/classifier-dev-eval.ts` gives exactly the
  numbers committed in `classifier-dev-eie-02-4.json` for v2, v3 and v4.
  The new formulas did not change any classification on that data.
- `npm run eval:engine` gives the same metrics on this branch as on
  `main` (no metric changed). Against the older committed baseline
  `eval/engine/results/latest.json` it reports differences, which also
  appear on `main`; they predate this milestone and are not caused by it.

## Coverage

Chapters with at least one formula or fact card, from each entry's
`taughtIn`:

| Track | Subject | Chapters | Formulas before → now | Fact cards before → now |
|---|---|---|---|---|
| CBSE | Physics | 28 | 7 → 11 | |
| CBSE | Chemistry | 19 | 3 → 4 | |
| CBSE | Mathematics | 26 | 2 → 3 | |
| CBSE | Biology | 32 | | 3 → 14 |
| JEE Main | Physics | 20 | 6 → 9 | |
| JEE Main | Chemistry | 20 | 3 → 4 | |
| JEE Main | Mathematics | 14 | 2 → 3 | |
| NEET (UG) | Physics | 20 | 6 → 9 | |
| NEET (UG) | Chemistry | 20 | 3 → 4 | |
| NEET (UG) | Biology | 10 | | 2 → 7 |

The roadmap asked for "remaining chapters". That is not done. Most
chemistry and mathematics chapters need non-numerical knowledge (reactions,
proofs, calculus) that a single-formula library cannot hold, and every
entry still needs two human reviewers. Further coverage is authoring
volume, tracked as a blocker in `docs/PHASE1_APPROVAL.md` §8.

## Checks

- `npm run check:quick`: all checks passed (guardrails, typecheck, lint,
  format, unit tests, data validation, question and knowledge seeds).
- Solver unit tests: 26 of 26 pass.
- pgTAP on the local database after a reset with the new seed: 197 of 197
  pass.
- `npm run -s data:validate`: 115 Knowledge Layer entries checked; 0 may be
  displayed under an active licence.

## Phase 1 checkpoint

All eight Phase 1 milestones are implemented and tested on development
data. **No release gate is met.** The gates need human-reviewed evidence
that does not exist yet:

| Milestone | State | What the gate needs |
|---|---|---|
| P1-M1 Knowledge Layer | Implemented, tested | Two reviewers to accept entries; the owner's licence decision |
| P1-M2 EIE-01 understanding | Implemented, tested; blind sets below gate | Human-reviewed blind set; rulings on the convention questions |
| P1-M3 EIE-03 solver | Implemented, tested; held-out below gate | Human-reviewed held-out set; ADR-029 decision |
| P1-M4 EIE-04 verifier | Implemented, tested; held-out 2.1 % false alarms vs 2 % gate | Human-reviewed evaluation |
| P1-M5 EIE-05 explanations | Implemented, tested; faithfulness measured | Human ratings |
| P1-M6 EIE-06 complexity | Implemented, tested | Expert pairwise judgements |
| P1-M7 EIE-02 integration | Implemented, tested | Human-reviewed blind set v4 |
| P1-M8 coverage | Implemented, tested; coverage partial | Reviewers for every new entry |

Owner decisions pending: reviewer appointments (volunteers at ₹0), ADR-029
(nerdamer-prime), the `eie-engineering-knowledge` licence, the EIE-01
convention questions, and G-2.

Nothing in this milestone spent money, called a hosted or external model,
contacted anyone outside the project, touched production, or read a blind
or held-out set.
