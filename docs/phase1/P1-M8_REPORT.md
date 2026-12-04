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
| Verifier `eie-04/10`: never verifies a graph that uses a new formula (not yet cleared); vocabulary, kinds and rules ready for when they are | `src/server/engine/verifier/verify.ts` |
| New development set, 30 items (24 answerable, 6 that must abstain) | `eval/engine/solver-dev-v2.yaml` |
| Tests: new formulas, constants, pruning label, the new formulas' values (unverified, no false alarm), 75 review probes that must never verify and 5 correct ones that must not be refuted | `src/server/engine/solver/solver.test.ts`, `src/server/engine/verifier/verify.test.ts`, `src/server/engine/verifier/review-probes.ts` |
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
abstained. `eie-03/7` prunes readings, but only when the full set would
exceed that limit; below it, nothing changes from `eie-03/6`. For each
ambiguous number it keeps the options that share a formula with the most
other stated quantities or the target. Values that no word placed are
pruned first; a tie that words left ("force": Newton's F or the centripetal
F) is pruned only if the readings still exceed the limit.

Pruning is a guess, not a reading. The independent review showed that a
length with no role in the problem ("held 3 m above") gets bound to the
only length left, a circle's radius. So when no word near a value chose its
options and pruning narrowed them, its given step is labelled "role not
stated; chosen by fit with one formula", and EIE-04 never verifies a graph
with such a step. Such an answer is never shown as correct. This costs some
coverage with older formulas: "A force of 10 N acts on a 2 kg ball moving at
4 m/s for 2 s. Find the final velocity." is answered correctly (14 m/s) but
is now unverified, where `main` verified it, because the larger library
pushes it past the reading limit.

### Verifier: the new formulas are not yet cleared for verification

**A graph that uses any of the 19 new formulas is never verified in
`eie-04/10`.** The solver may answer such a question, but the answer is
not shown as correct. The formulas wait for a human-reviewed held-out
evaluation.

Why: seven independent reviews of this PR each found new, natural wording
where the pipeline answered wrongly with a new formula and EIE-04 still
said "verified". Each round was fixed, and the next round found a new kind
of mistake. The mistakes are about meaning that a formula ignores: whose
mass it is (a test mass, a mass kept in a car), which radius (a ball's, a
planet's, a distance from the surface), which body does the work, net
versus single quantities, the sign of work and potential energy,
relativistic speeds, angular frequency, and what "number of molecules"
means. Rules written one review at a time did not converge. This is the
same pattern P1-M4 recorded for the earlier formulas, and the earlier
formulas also carry no human-reviewed evidence.

What `eie-04/10` still adds, so that clearing a formula later is a one-line
change:
- the words the new formulas need, plain only in a graph that uses a new
  formula. The final review showed that making them plain everywhere let
  wrong answers with older formulas through ("temperature raised by 300 K"
  read as T, an arc read as a displacement on a circle, the current in an RC
  circuit, molarity over a solvent's volume). For older formulas the
  vocabulary is now the same as on `main`;
- the quantity kinds the new formulas produce, read only in a graph that
  uses a new formula. A ninth review found that reading "energy" everywhere
  let a kinetic-energy-only answer verify for "find its energy" when the
  body also has potential energy; for older formulas the kinds are now the
  same as on `main`;
- the rules the reviews led to, which only make a verdict more cautious: molality only with "<mass> of solvent"; work only for a force
  "in the direction of motion" and never with braking, uniform motion,
  "net" or "by the <body>"; m g h never for a body moving down or at
  heights over 32 km; surface gravity and escape speed only when the mass
  is the planet's; circular motion only with the circle's or path's
  radius; nothing above 0.1 c, nothing in rad/s, no salt as molecules, a
  de Broglie target only through the de Broglie relation;
- target matching: "number of molecules" and "number of moles" read as one
  quantity each, and a target read only loosely (kinds found in the whole
  description, not its head) never passes and never fails;
- a mass "kept in", "held by" or "placed on" something is never that
  thing's mass. This one also closes a wrong "verified" answer on `main`
  with the older kinetic-energy formula.

75 stems from the reviews are regression probes that must never verify, and
5 correct answers must never be refuted.

A body's speed at or above c is refuted, as on `main`; only a wave speed
from f λ may land within 5 % above c without being refuted. Speeds are now
compared in SI, so a correct speed given in km/h is no longer refuted.

## End-to-end evaluation (development data only)

All sets were written by the same agent that wrote the code, and every key
is agent-written. **None of this is evidence for a release gate.** Runs on
2026-12-04 at knowledge version `68688c56c1b33afd`.

### Solver (EIE-01 → EIE-03)

| Set | Answerable | Agree with key | Wrong | Abstained | Answered where key expects abstention |
|---|---|---|---|---|---|
| solver-dev-v1, before (`eie-03/6`, run on `main` before this PR; not committed) | 30 | 27 | 0 | 3 | 0 |
| solver-dev-v1, now (`eie-03/7`) | 33 | 30 | 0 | 3 | 0 |
| solver-dev-v2, now (new set) | 24 | 20 | 0 | 4 | 1 (e28, a wrong value) |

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
- Known gaps found while fixing the review: "a circular track of radius
  100 m" abstains, because "radius" also matches a planet's radius; the
  arithmetic-progression formulas do not check that n is a whole number
  (latent, since the solver cannot reach those targets yet); and the
  kinematics formulas assume uniform acceleration when a stem does not say
  so (a limitation from earlier milestones).
- Found by the ninth review (head against `main` on 2,940 stems; none of
  these is verified, but the solver now answers where `main` abstained):
  a braking force ("comes to rest in 50 m") answered as 0 N through the
  centripetal-force formula; the acceleration at the earth's surface
  answered with standard g while the stated radius and mass go unused;
  and e28 above. Escape speed for "a planet has a radius … and a mass …"
  and a worded initial speed placed by formula fit are now unverified where
  `main` verified them (correct answers, more caution). The same review
  found that the new "energy" kind let a kinetic-energy-only answer verify
  for "find its energy" when the body also has potential energy; the new
  kinds are now read only in graphs that use a new formula, and those stems
  are probes.

### Verifier (EIE-04)

| Sets | Correct graphs | Verified | Unverified | Refuted (false alarm) | Planted errors | Planted errors verified |
|---|---|---|---|---|---|---|
| solver-dev-v1 + verifier-dev-v1, before (`eie-04/9`) | 72 | 69 | 3 | 0 | 1176 | 0 |
| same two sets, now (`eie-04/10`) | 75 | 69 | 6 | 0 | 1185 | 0 |
| all three sets, now | 95 | 69 | 26 | 0 | 1185 | 0 |

The 69 verified graphs are the ones verified before this PR; nothing that
uses a new formula is verified. No correct graph is refuted, and the one
wrong graph (e28) is unverified.

### Explanations (EIE-05)

Explanations are composed only from verified graphs, so the count is the
same as before this PR: 69 composed, 69 faithful, 2588 of 2588 planted
unfaithful edits caught.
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
- Engine unit tests: 231 of 231 pass, including 47 solver and verifier tests.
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
| P1-M8 coverage | Implemented, tested; coverage partial; new formulas not cleared for verification | Reviewers for every new entry; a human-reviewed held-out set for the new formulas |

Owner decisions pending: reviewer appointments (volunteers at ₹0), ADR-029
(nerdamer-prime), the `eie-engineering-knowledge` licence, the EIE-01
convention questions, and G-2.

Nothing in this milestone spent money, called a hosted or external model,
contacted anyone outside the project, touched production, or read a blind
or held-out set.
