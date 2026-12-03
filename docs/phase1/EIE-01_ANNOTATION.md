# EIE-01 annotation convention (format, quantities, target)

Used for the EIE-01 development set (`eval/engine/understanding-dev.yaml`)
and every blind parse set. The labels say what a careful teacher reads from
the question text alone, without solving it.

## Item

```yaml
- id: ud-cbse-001            # unique
  track: CBSE                # CBSE | JEE_MAIN | JEE_ADV | NEET_UG (the exam the item is written for)
  stem: "..."                # question text, without the options
  options: { A: "...", B: "..." }   # only when the options are separate; omit otherwise
  format: numerical          # see Formats
  quantities:                # see Quantities; [] when there are none
    - { value: 20, unit: "m/s" }
  target: { kind: numeric, unit: "m" }   # see Target; unit only when the question asks for one
```

All items are original, written in the author's own words. Never copy from
NCERT, coaching or publisher material, or from any past paper.

## Formats

| format | When |
|---|---|
| `mcq_single` | Options are given and exactly one is to be chosen. Statement-I/Statement-II questions with the usual four options count here. |
| `mcq_multi` | Options are given and the text says one or more may be correct ("one or more", "more than one", "select all that apply", "which of the following is/are"). |
| `assertion_reason` | An Assertion (A) and a Reason (R) are given. |
| `match_columns` | Two lists or columns (List-I / List-II, Column I / Column II) are to be matched, with or without coded options. |
| `integer` | No options; the answer is stated to be an integer (or "nearest integer", "non-negative integer"). |
| `numerical` | No options; a numerical value is asked for and it is not stated to be an integer. |
| `expression` | No options; an algebraic expression, derivative, integral in closed form, or a formula "in terms of" given symbols is asked for. |
| `subjective` | No options; a proof, derivation, explanation, definition, diagram or comparison is asked for (CBSE descriptive style). |

## Quantities

A quantity is a number given as data in the **stem** (not in the options),
with its unit.

- `value`: the number as written (`2.5 × 10^3` → 2500, `3e8` → 300000000).
  A sign is part of the value (`-4 °C` → -4).
- `unit`: the unit as written, in the engine's unit syntax: `m/s`, `m/s^2`,
  `kg`, `J`, `mol/L`, `g/mol`, `ohm`, `deg` for degrees of angle, `degC` for
  degrees Celsius, `%` for percent, `1` for a pure number. Words become
  symbols (`metres` → `m`, `seconds` → `s`, `moles` → `mol`).
- A temperature written in °C is `degC` when it is a reading (`at 27 °C`)
  and `K` when it is a change (`rises by 20 °C` → 20 K). Inside a
  compound unit `°C` is an interval: `J g⁻¹ °C⁻¹` → `J/(g*K)`.
- Fahrenheit is not supported in v1: such numbers are not labelled.
- A dash between two numbers is a range, not a sign (`20-30 °C` → 20 and
  30 °C). Indian digit grouping is read as written (`1,50,000` → 150000).
- A symbol given with the number may be recorded (`symbol: u`); it is not
  scored.

Include:
- numbers with a unit (`20 m/s`, `30°`, `5 %`, `27 °C`);
- a pure number given as data (`a 5 Ω resistor and 3 identical cells`:
  5 ohm and 3), including `n = 4`, `pH 3`, `refractive index 1.5`;
- an assignment of a value to a symbol, with or without a unit
  (`g = 10 m/s²`, `x = 2`).

Exclude:
- numbers inside a mathematical expression or equation that is the object
  of the question (`x^2 - 5x + 6 = 0`, `sin 2x`, `∫ 0 to 1`, `f(x) = 3x + 2`):
  the expression is read as an expression, not as quantities;
- numbers inside chemical formulas, charges and names (`H2SO4`, `SO4^2-`,
  `2-methylpropane`), and isotope mass numbers (`C-14`);
- labels and counters: option letters or numbers, list numbers, `Class 11`,
  `Statement I`, `List-II`, years, "the first", ordinal words;
- numbers written as words (`two blocks`) — not counted in v1;
- the answer unit in "in metres" or "(in J)": that is the target unit.

The same value given twice counts twice only if it is stated twice as data.

## Target

| kind | When |
|---|---|
| `numeric` | A number is asked for (formats `numerical`, `integer`). |
| `expression` | An expression is asked for (format `expression`). |
| `choice` | An option is to be chosen or columns matched (`mcq_*`, `assertion_reason`, `match_columns`). |
| `proof` | "Prove", "show that", "derive". |
| `fact` | Explain, state, define, describe, compare, give reasons, draw. |

`unit`: the unit the answer is asked in, when the text gives one ("in
metres" → `m`, "(in kJ/mol)" → `kJ/mol`). Omit otherwise.

## Scoring (what the release gate measures)

- Format accuracy: exact match of `format`. Gate (provisional): ≥ 98 %.
- Quantity F1: a predicted quantity matches a gold quantity when the values
  agree within a relative 1e-6 after conversion to SI and the units have the
  same dimension; each gold quantity matches at most once. Gate
  (provisional): F1 ≥ 95 %.
- Reported but not gated: target kind accuracy and target unit accuracy.

A gate is met only on a blind set whose labels two independent human
reviewers checked, with adjudication (docs/PHASE1_APPROVAL.md §2, §4). Sets
labelled by an agent give engineering indicators only.
