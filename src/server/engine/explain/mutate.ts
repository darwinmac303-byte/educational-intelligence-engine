/**
 * Mutation harness for EIE-05's faithfulness checker (P1-M5): plants one
 * known unfaithfulness in a faithful explanation, so the checker's catch
 * rate can be measured per kind. Test tooling only.
 */
import type { Explanation, SolutionGraph } from "../qr/types.ts";

export const EXPLANATION_MUTATIONS = [
  "number_changed", // a number in a step 10 % off
  "number_sign_flipped", // a number's sign flipped
  "answer_value_changed", // the stated answer 5 % off
  "unit_swapped", // a unit replaced by another unit
  "step_dropped", // a step removed
  "steps_reordered", // a step moved before the steps it depends on
  "citation_wrong", // a step cites another node than the one it explains
  "formula_name_swapped", // a step names another formula
  "constant_name_swapped", // a step names another constant
  "symbol_renamed", // "x =" names a quantity no step cites
  "meaning_swapped", // "the final velocity" becomes another quantity
  "claim_inserted", // an extra numeric claim not in the graph
] as const;
export type ExplanationMutation = (typeof EXPLANATION_MUTATIONS)[number];

export type ExplanationMutant = {
  readonly kind: ExplanationMutation;
  readonly explanation: Explanation;
  readonly note: string;
};

const NUM = /(?<![A-Za-z0-9_.^])-?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g;
const UNIT_SWAP: Readonly<Record<string, string>> = {
  "m/s": "km/h",
  "m/s^2": "m/s",
  s: "min",
  m: "cm",
  kg: "g",
  N: "kN",
  J: "kJ",
  K: "degC",
  Pa: "atm",
  mol: "mmol",
  "J/mol": "kJ/mol",
  V: "mV",
  A: "mA",
  ohm: "kohm",
  L: "mL",
  rad: "deg",
};

export function explanationMutants(
  e: Explanation,
  graph: SolutionGraph,
  names: {
    readonly formulas: readonly string[];
    readonly constants: readonly string[];
    readonly meanings: readonly string[];
  },
): ExplanationMutant[] {
  const out: ExplanationMutant[] = [];
  const withStep = (i: number, text: string, nodes = e.steps[i]!.nodes): Explanation => ({
    ...e,
    steps: e.steps.map((s, j) => (j === i ? { text, nodes: [...nodes] } : s)),
  });
  const push = (kind: ExplanationMutation, ex: Explanation, note: string) => {
    if (JSON.stringify(ex) !== JSON.stringify(e)) out.push({ kind, explanation: ex, note });
  };
  const last = e.steps.length - 1;

  e.steps.forEach((s, i) => {
    const nums = [...s.text.matchAll(NUM)];
    nums.forEach((m, k) => {
      if (k > 2) return;
      const at = m.index ?? 0;
      const x = Number(m[0]);
      if (x === 0) return;
      const swap = (r: string) => s.text.slice(0, at) + r + s.text.slice(at + m[0].length);
      if (i === last)
        push(
          "answer_value_changed",
          withStep(i, swap(String(Number((x * 1.05).toPrecision(4))))),
          `${m[0]} → ×1.05`,
        );
      else
        push(
          "number_changed",
          withStep(i, swap(String(Number((x * 1.1).toPrecision(4))))),
          `step ${i}: ${m[0]} → ×1.1`,
        );
      push("number_sign_flipped", withStep(i, swap(String(-x))), `step ${i}: ${m[0]} → ${-x}`);
    });
    for (const [u, v] of Object.entries(UNIT_SWAP)) {
      const re = new RegExp(`(\\d) ${u.replace(/[/^]/g, (c) => `\\${c}`)}(?=[.,;]|\\s|$)`);
      if (re.test(s.text))
        push("unit_swapped", withStep(i, s.text.replace(re, `$1 ${v}`)), `step ${i}: ${u} → ${v}`);
    }
    const use = /\bUse (.+?):/.exec(s.text);
    if (use) {
      const other = names.formulas.find((n) => n !== use[1]);
      if (other)
        push(
          "formula_name_swapped",
          withStep(i, s.text.replace(use[1]!, other)),
          `step ${i}: ${other}`,
        );
    }
    const take = /\bTake the (.+?):/.exec(s.text);
    if (take) {
      const other = names.constants.find((n) => n !== take[1]);
      if (other)
        push(
          "constant_name_swapped",
          withStep(i, s.text.replace(take[1]!, other)),
          `step ${i}: ${other}`,
        );
    }
    const sym = /(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(s.text);
    if (sym)
      push(
        "symbol_renamed",
        withStep(i, s.text.replace(sym[0], sym[0].replace(sym[1]!, "q_x"))),
        `step ${i}: ${sym[1]} → q_x`,
      );
    const mean = /(?:, the |\bSo the |^Given )(.+?)(?:\.$| is |:)/.exec(s.text);
    if (mean) {
      const other = names.meanings.find((n) => n !== mean[1] && n.length > 3);
      if (other)
        push(
          "meaning_swapped",
          withStep(i, s.text.replace(mean[1]!, other)),
          `step ${i}: ${other}`,
        );
    }
    const others = graph.nodes.map((n) => n.id).filter((id) => !s.nodes.includes(id));
    if (others.length && s.nodes.length)
      push(
        "citation_wrong",
        withStep(i, s.text, [others[0]!, ...s.nodes.slice(1)]),
        `step ${i}: cites ${others[0]}`,
      );
    if (i !== last)
      push("step_dropped", { ...e, steps: e.steps.filter((_, j) => j !== i) }, `step ${i} dropped`);
  });
  // A step that computes something moved to the front.
  const k = e.steps.findIndex((s, i) => i > 0 && s.text.startsWith("Use "));
  if (k > 0)
    push(
      "steps_reordered",
      { ...e, steps: [e.steps[k]!, ...e.steps.filter((_, j) => j !== k)] },
      `step ${k} moved first`,
    );
  push(
    "claim_inserted",
    withStep(last, `${e.steps[last]!.text} That is about 7.391 times the first value.`),
    "extra claim",
  );
  return out;
}
