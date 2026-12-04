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
| Verifier `eie-04/10`: quantity kinds and plain words for the new formulas; new rules that leave a solution unverified (listed below) | `src/server/engine/verifier/verify.ts` |
| New development set, 30 items (24 answerable, 6 that must abstain) | `eval/engine/solver-dev-v2.yaml` |
| Tests: new formulas, constants, pruning label, verified cases with their values, 54 review probes that must never verify and 5 correct ones that must not be refuted | `src/server/engine/solver/solver.test.ts`, `src/server/engine/verifier/verify.test.ts`, `src/server/engine/verifier/review-probes.ts` |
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
other stated quantities or the target.

Pruning is a guess, not a reading. The independent review showed that a
length with no role in the problem ("held 3 m above") gets bound to the
only length left, a circle's radius. So when no word near a value chose its
options and pruning narrowed them, its given step is labelled "role not
stated; chosen by fit with one formula", and EIE-04 never verifies a graph
with such a step. Such an answer is never shown as correct.

### Verifier

The verifier only verifies questions whose words lie inside a closed
vocabulary. `eie-04/10` adds the words the new formulas need and the
quantity kinds they produce (energy, work, power, momentum, period,
frequency, wavelength, charge, half-life, molality, particle count). It
leaves a solution unverified when:
- a solution formula is used in a question about water (kept from
  `eie-04/9`);
- molality is used and the question does not name the mass as the
  solvent's, or says "solution" (the stated mass may be the solution's);
- W = F d is used and the question does not say the force acts in the
  direction of motion, or mentions braking, slowing, friction, resistance,
  up, down or a circle;
- m g h is used for a body that moves down, falls, drops or is lowered (the
  sign and the reference level are open);
- m g h is used with a height in km, a height above 32 km, or a satellite,
  orbit, planet or radius in the question;
- a circular-motion formula is used and the question does not name the
  radius (a circumference, diameter or "3 m across" is not the radius);
- surface gravity is used for a question about a height above, or depth
  below, the surface;
- a given step carries the solver's "chosen by fit" label;
- surface gravity is used in a question about an orbit or a satellite;
- any speed in the graph is above 0.1 c (momentum, kinetic energy and the
  de Broglie relation need relativity there);
- a stated value has a unit in rad/s (an angular frequency is not a
  frequency in Hz);
- a de Broglie wavelength is asked and the de Broglie relation is not used;
- a particle count is asked for a salt (formula units, not molecules);
- surface gravity or escape speed is used and the stated mass is not tied
  to the planet ("a planet of mass", "the mass of the planet", "its mass");
- a mass is carried by something else ("a car carries a 2 kg mass");
- circular motion is used and the radius is not the circle's or path's
  ("circle of radius", "radius of the path", "r =").

When the start of the target names no quantity ("surface gravity of a
planet of mass …"), EIE-04 reads the kinds from the whole description. Such
a loose reading never passes and never fails: a better-fitting step makes
the match inconclusive, and so does a fitting answer, because the kinds may
come from a given ("number of molecules in the amount of gas"). "Number of
molecules" and "number of moles" are read as one quantity each. A computed
speed up to 5 % above c is inconclusive (c and data rounded to two figures),
not refuted.

It also no longer treats "gravity" or "due" as plain words on their own; only
"acceleration due to gravity" is. 

An independent review of the first version of this PR found natural wording
that the pipeline answered wrongly and EIE-04 marked verified: molality over
a solution's mass, m g h at 3200 to 6400 km, and a circle's circumference or
diameter read as its radius. A second review of the fixes found more: "the
force of gravity" answered with the centripetal force, surface gravity from
an orbital radius, near-light speeds, rad/s read as Hz, a de Broglie
wavelength of a sound wave, and one false alarm on light's speed. A third
review found work done by a braking force verified as positive, and m g h
verified for a body moving down. A fourth review found a test mass taken as
a planet's mass, a carried mass taken as the carrier's, a planet's radius
used for a circle, and correct "surface gravity" answers refuted. A fifth
review found a count of molecules answered in moles and verified (the same
hole exists on `main`), and a wave speed from two-figure data refuted. A
sixth review found net work at uniform speed, the net charge on a
capacitor, molality over "solvent with the solute", and work done by the
moved body, all verified with the wrong value. These now stay unverified:
"net" with any of the new formulas; work with uniform motion, rest or "by
the <body>"; molality unless the mass is stated as "<mass> of solvent" or
"the mass of the solvent is", without "with". The rules above close those
cases; for
work, molality and m g h they are allowlists (the wording must say what the
formula assumes), not lists of bad words. 54 review stems are now
regression probes that must never verify, and 5 correct ones must not be
refuted. As in every earlier round, a fresh review may find more. EIE-04 is not a safety net
until a human-reviewed evaluation measures it.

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

### Verifier (EIE-04)

| Sets | Correct graphs | Verified | Unverified | Refuted (false alarm) | Planted errors | Planted errors verified |
|---|---|---|---|---|---|---|
| solver-dev-v1 + verifier-dev-v1, before (`eie-04/9`) | 72 | 69 | 3 | 0 | 1176 | 0 |
| same two sets, now (`eie-04/10`) | 75 | 70 | 5 | 0 | 1197 | 0 |
| all three sets, now | 95 | 83 | 12 | 0 | 1372 | 0 |

The extra graphs come from the newly answerable keys. The 12 unverified
correct graphs use words outside the vocabulary (for example "book",
"shelf", "motor", "bulb"), or meet one of the rules above (d12 and e03 are
work without "in the direction of motion"; e20 is molality in water). Leaving them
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
- Engine unit tests: 230 of 230 pass, including 46 solver and verifier tests.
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
