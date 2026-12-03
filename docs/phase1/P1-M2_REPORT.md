# P1-M2 report: EIE-01 deterministic question understanding

Date: 2026-12-03. This is the P1-M2 milestone of `docs/PHASE1_APPROVAL.md` §5 (ADR-030).

**Status: Implemented, tested (engineering).** The EIE-01 release gate is **not met**:
- on the independent blind set, format accuracy is 92.5 % and quantity F1 is 94.4 %, against 98 % and 95 %;
- both sets were labelled by agents, and no human has reviewed them.

`UNDERSTANDING_RELEASE_GATE.met` stays `false`. A parse remains a suggestion that needs human confirmation before anything acts on it.

## What was built

| Part | Where |
|---|---|
| Annotation convention: formats, quantity include/exclude rules, target kinds, scoring | `docs/phase1/EIE-01_ANNOTATION.md` |
| Parser: `detectFormat`, `extractQuantities`, `detectTarget`, `understand`. Deterministic, no model, no solving | `src/server/engine/understand/understand.ts` |
| Scorer and set schema: SI and dimension matching, one-to-one, P/R/F1 | `src/server/engine/understand/score.ts` |
| Evaluation script. `EIE_BLIND_EVAL=1` prints aggregates only | `scripts/evaluate-understanding.ts` (`npm run eval:understanding`) |
| Development set: 80 original items, 20 per track, written and labelled by the parser's author | `eval/engine/understanding-dev.yaml` |
| Blind set v1: 160 original items, 40 per track, written and labelled by an independent agent that never saw the parser or the dev set | `eval/engine/understanding-blind-v1.yaml` (SHA-256 `22ca598b…5e5b46`) |
| Units added: `day`, `yr` (Julian year). Dioptre is read as m⁻¹ only in lens contexts | `src/server/engine/units.ts`, `understand.ts` |
| Engine exports | `src/server/engine/index.ts` |

After the independent review the parser became `eie-01/2`; see below.

## Results (engine `eie-01/1`, frozen at commit `9aa94e0`)

All numbers below are engineering indicators. None of them is release-gate evidence.

| Set | Track | n | Format | Quantity P | Quantity R | Quantity F1 | Target kind | Target unit |
|---|---|---|---|---|---|---|---|---|
| Dev (tuned on) | all | 80 | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |
| **Blind v1** | CBSE | 40 | 100 % | 90.9 % | 100 % | 95.2 % | 100 % | 95.0 % |
| **Blind v1** | JEE Main | 40 | 100 % | 92.7 % | 96.9 % | 94.7 % | 100 % | 80.0 % |
| **Blind v1** | JEE Advanced | 40 | **70.0 %** | 92.6 % | 98.0 % | 95.2 % | 100 % | 97.5 % |
| **Blind v1** | NEET-UG | 40 | 100 % | 90.7 % | 92.9 % | 91.8 % | 100 % | 100 % |
| **Blind v1** | all | 160 | **92.5 %** | 91.9 % | 97.0 % | **94.4 %** | 100 % | 93.1 % |

Result files: `eval/engine/results/understanding-dev-9aa94e0.json` and `understanding-blind-v1-9aa94e0.json` (aggregates only).

**The dev numbers show overfitting.** The parser was tuned on the dev set until every item passed. The blind set is the honest measure.

**Gate status per track.**
- On format, JEE Advanced misses badly. Its blind items are mostly multi-correct, match-the-columns and integer types.
- On quantity F1, NEET misses and JEE Main is just under.
- CBSE and JEE Advanced pass the F1 threshold on this set.

Precision is lower than recall: the parser reports numbers that the labels do not count as data. Which items fail is not known to the author, by design.

**Run discipline.**
- The blind set was run once, with aggregates only, after the engine was committed.
- No parser change was made after the run.
- Any improvement must be tuned on dev data, and then measured on a **new** blind set (v2). Blind v1 is now spent for tuning purposes.

**Disclosure.** The blind-set agent's hand-back listed convention ambiguities it met. Some of these described individual items in passing, for example a "√3 = 1.732" assignment, a heart rate in beats per minute, and a coil's turns. The author read the hand-back after the last parser change and before the blind run. The parser was not changed after reading it, and the commit order shows this. Even so, blind v1 should not be used again for tuning, and the next blind set's agent is told to report ambiguities without item details.

## Follow-up round: dev batch 2, engine `eie-01/3`, blind v2

The dev set grew to 120 items. The 40 new items, by the same author, concentrate on JEE Advanced formats and NEET quantity styles. The parser was tuned on dev data only, then frozen at commit `e775cbd` as `eie-01/3`.

Next, a new independent agent wrote blind v2: 160 original items, 40 per track, declared `blind: true`, SHA-256 `d6ae46e1…2366e8`. That agent read only the convention and `units.ts`, and its hand-back was limited to counts and ambiguities stated in general terms. Blind v2 was run once, with aggregates only.

| Set | Track | n | Format | Quantity P | Quantity R | Quantity F1 | Target kind | Target unit |
|---|---|---|---|---|---|---|---|---|
| Dev (tuned on) | all | 120 | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |
| **Blind v2** | CBSE | 40 | 97.5 % | 93.0 % | 95.2 % | 94.1 % | 97.5 % | 100 % |
| **Blind v2** | JEE Main | 40 | 100 % | 92.1 % | 96.7 % | 94.3 % | 100 % | 87.5 % |
| **Blind v2** | JEE Advanced | 40 | 100 % | **68.4 %** | 100 % | **81.3 %** | 100 % | 97.5 % |
| **Blind v2** | NEET-UG | 40 | 100 % | 97.6 % | 97.6 % | 97.6 % | 100 % | 100 % |
| **Blind v2** | all | 160 | **99.4 %** | 85.2 % | 97.4 % | **90.9 %** | 99.4 % | 96.3 % |

Result files: `eval/engine/results/understanding-dev-e775cbd.json` and `understanding-blind-v2-e775cbd.json`.

**Reading.**
- Format detection improved from 92.5 % to 99.4 %. JEE Advanced went from 70 % to 100 %. On this agent-labelled set, format is above the provisional 98 % threshold.
- Quantity F1 fell from 94.4 % to 90.9 %, almost entirely through JEE Advanced precision (68 %). Recall is 100 % there, so the parser reports numbers that the labels leave out.
- The blind agent's own ambiguity list (general terms only) explains the likely cause. It left out numbers in mathematical objects that are not what the question asks about: coordinates, set elements, vector components, intervals, and limits of integrals. The convention excludes only "the expression that is the object of the question".
- This is a convention disagreement first and a parser question second. It needs the human reviewers' ruling before it is tuned. Tuning the parser to one agent's reading would only move the problem.

**Gate.** Not met. Quantity F1 is below 95 %. In any case, neither blind set has been checked by humans.

Blind v2 is now spent for tuning; its numbers belong to `eie-01/3`.

**Review of this round and engine `eie-01/4`.** An independent review (no blind data read) found nothing at high severity. It confirmed that the parser did not change after the blind v2 run and that every number above matches the result files. It found one medium regression, fixed before merge: a rule meant for "2A → B" and "det(2A)" also dropped real units such as "(at 298K)" and "(2A)". The fixed rule applies only after a function bracket or before a reaction sign, and "2A(g)" species are no longer read as amperes. Other fixes:
- "match the following" counts as a format cue only at the start of a sentence;
- matrix orders are data again, as the convention says;
- a variable declared an integer ("n can be any positive integer") no longer makes the format `integer`;
- "per S" is no longer read as per siemens;
- a second re-review approved; its last should-fix items (sentence-position of "match the following", declared-integer symbols, "2A + 3A", phase labels only on species) were applied with tests ("det (2A)" with a space stays read as 2 A, because the same pattern is "a current (2A)");
- one dev label was corrected (ud-ja-029: `numerical`, plus the stated sum as data).

This makes the parser in this PR **`eie-01/4`**. It is not blind-measured: v1 and v2 are spent. On the dev set it scores format 100 % and quantity F1 99.7 %, with one known miss (a value stated in a condition, question 8).

## Convention questions for the human reviewers

Each of these needs a ruling before the human-reviewed blind set. The first six came from blind v1's agent and from building the dev set:

1. Statement or coded-option questions phrased "which … is/are", with single-answer coded options such as "A and B only". Is this `mcq_single` or `mcq_multi`?
2. Numbers inside Assertion, Statement or List entries (for example List-II values written in the stem). Are they data? The dev set currently leaves list contents out.
3. Counts ("the number of isomers") without the word "integer". The convention says `numerical`; examiners would often treat these as integer-type.
4. Ordinal numerals ("10th term"), counts without units (turns, base pairs) and per-event rates.
5. Fractions as written ("4/3"), and coefficient targets ("x × 10⁻² mol, find x").
6. Units the engine does not parse yet: kΩ, mmol, siemens, Å, mmHg, Bq, kWh.

Blind v2's agent added:

7. Numbers in mathematical objects that are not the object of the question: coordinates, set elements, vector components, intervals, limits of integrals and sums, and matrix orders ("3 × 3"). This is the likely cause of the JEE Advanced precision drop (a hypothesis; the author cannot inspect blind items). The dev set now labels matrix orders as data, as the convention reads today.
8. Equations given as constraints, and values stated in a condition ("the sum of the coefficients is 1").
9. Numbers inside claims being judged, in Assertion and Statement items.
10. Percentage rates per annum.
11. Ranges of temperature differences.
12. Products of constants.
13. "Derive an expression for … in terms of …": is it a proof or an expression?
14. A symbol declared an integer ("k is a non-negative integer. Find k."): is that an integer-answer statement? The parser treats it as one only when the declared symbol is the one asked for.

## Independent code review and engine `eie-01/2`

An independent reviewer (code-reviewer agent; it did not read the blind or classifier sets) found nothing at high severity and confirmed that the parser did not change between the freeze (`9aa94e0`) and the blind run, and that every number here matches the result files. Its should-fix findings were fixed after the blind run, which makes the merged parser **`eie-01/2`**:

| Finding | Fix |
|---|---|
| Blind mode was opt-in; a mistyped command would print item-level misses | Fails closed: a set is blind if `EIE_BLIND_EVAL=1`, its path contains "blind", or it declares `blind: true`; schema errors on a blind set print only a count |
| Gold units that do not parse silently lowered recall | Gold and target units must parse (schema refine). Blind v1 checked with `--validate-only` (counts only): all 160 items valid, so the v1 figures are unaffected |
| Range dash read as minus (`20-30 °C` → −30) | A dash right after a digit is a range |
| Indian grouping (`1,50,000`) split in two | Read as 150000 |
| `degC`/`%` not readable by the unit parser; Celsius changes given an absolute SI value | `toSI()` is the one conversion, documented on `Quantity.unit`; a change (`rises by 20 °C`) is 20 K |
| `°F` read as an angle, `℃` missed | `℃` is degC; Fahrenheit numbers are not labelled (unsupported in v1) |
| `m s-1`, `J g⁻¹ °C⁻¹` cut short | Read as `m*s^-1` and `J*g^-1*K^-1` |
| Quadratic time on long input | Stems over 8,000 characters are refused with `UnderstandingInputError`; the slow regex is bounded |
| Nits: empty-track aggregate showed 100 %; loose dev regression threshold; "Find x" read as descriptive | Null metrics for n = 0; the dev test asserts 100 %; fixed |

A second independent review of these fixes found one leak, fixed before merge: a YAML syntax error in a blind set printed the offending source lines. Blindness is now decided before the YAML is parsed (environment, path, or a `blind: true` line), and a blind set's parse error prints only "set is not valid YAML". It also narrowed the Celsius-change rule to change verbs and `ΔT =` (so "surrounded by 25 °C air" stays a reading), and the `-1` exponent style is read only inside compound units ("V-1" stays a label).

The blind v1 numbers above belong to `eie-01/1`. `eie-01/2` has **not** been measured on a blind set: blind v1 is spent, and its next measurement is blind v2. Convention additions made with these fixes (Celsius changes, ranges, Indian grouping, Fahrenheit) apply from blind v2.

**Independence record.** The blind-set agent's hand-back states that it read only the annotation convention, the top of the question fixtures file and `units.ts`, ran no EIE-01 code, and did not open the parser, the dev set or the classifier blind sets. It reported SHA-256 `22ca598b…5e5b46`; the evaluation script hashed the same value for the committed file. Nothing but convention keeps a later session from reading the committed blind set; a read-blocking guardrail hook for blind files is a follow-up.

## Tests

| Check | Result |
|---|---|
| Engine unit tests (18 for EIE-01) | 110 / 110 pass |
| `check:quick` (typecheck, lint, format, unit, seeds) | PASS |
| Integration mode against local Supabase | 307 / 307 pass, after the review fixes |
| pgTAP | 197 / 197 pass (no migration in this milestone) |
| Guardrail tests; `check-pr` | 19 / 19 pass; no errors |

## What is next

- **EIE-01 quantity rules** wait for the reviewers' rulings above; the next blind set (v3) should be labelled under the ruled convention.
- **Then P1-M3** (solver core and the ≥200-problem symbolic comparison).
- **Release gate.** Two human reviewers and an adjudicator must check a blind set's labels (§4). Until then the gate cannot be met, whatever the numbers.
