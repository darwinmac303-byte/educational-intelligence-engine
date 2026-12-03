/**
 * Mutation harness for EIE-04 (P1-M4): plants one known error in a correct
 * SolutionGraph, so the verifier's catch rate can be measured per error class.
 *
 * "Consistent" mutations recompute every downstream node, so the graph is
 * internally consistent and only the planted error is wrong: this is how a
 * real solver mistake looks (a misread value, a wrong formula, an
 * unconverted unit). "Inconsistent" ones change one value and nothing else.
 *
 * Test tooling only; never used on content shown to students.
 */
import type { Quantity, SolutionGraph, SolutionNode } from "../qr/types.ts";
import { parseUnit, sameDimension } from "../units.ts";
import { evalVerifierExpr } from "./evaluate.ts";
import { scanRoots } from "./roots.ts";
import type { VerifierKnowledge } from "./verify.ts";

export const MUTATION_KINDS = [
  "given_value_scaled", // a given read 10 % off, propagated
  "given_sign_flipped", // a given's sign flipped, propagated
  "unit_not_converted", // a given left in its written unit (72 km/h used as 72 m/s), propagated
  "givens_swapped", // two givens of the same dimension swapped, propagated
  "givens_swapped_across_kinds", // two givens of different kinds swap numbers (3 s read as 3 m/s), propagated
  "constant_misbound", // a library constant bound to a variable it is not (g used as a car's a), propagated
  "constant_wrong", // a library constant 2 % off, propagated
  "formula_altered", // a formula step's expression changed (operator or power), propagated
  "formula_ref_swapped", // a formula step cites another library formula
  "step_value_perturbed", // one computed value 0.1 % off, nothing else changed
  "answer_perturbed", // the answer value 5 % off
  "answer_rounded", // the answer rounded to 2 significant figures
  "answer_wrong_node", // the answer reports a different node
  "answer_unit_relabelled", // the answer's unit label changed, value kept
  "compute_inserted", // an extra compute step (a product of two values) reported as the answer
  "foreign_formula", // the answer's step recomputed with another library formula over the same nodes
  "other_root", // a formula solved for an input takes another root, propagated
] as const;
export type MutationKind = (typeof MUTATION_KINDS)[number];

export type Mutant = {
  readonly kind: MutationKind;
  readonly graph: SolutionGraph;
  readonly note: string;
};

const clone = (g: SolutionGraph): SolutionGraph => structuredClone(g);
const dimOf = (u: string | undefined) => {
  try {
    return u === undefined ? undefined : parseUnit(u).dim;
  } catch {
    return undefined;
  }
};

/** Recomputes every node after index `from` (exclusive); false if a value cannot be found. */
function propagate(g: SolutionGraph, from: number): boolean {
  const values = new Map<string, number>();
  for (const [i, n] of g.nodes.entries()) {
    if (i > from && (n.kind === "formula" || n.kind === "compute" || n.kind === "answer")) {
      const scope = new Map(n.inputs.map((x) => [x, values.get(x) ?? NaN]));
      try {
        if (n.expr !== undefined) n.value = evalVerifierExpr(n.expr, scope);
        else if (n.equation !== undefined) {
          const eq = n.equation;
          const scan = scanRoots(
            (x) => evalVerifierExpr(eq, new Map([...scope, [n.id, x]])),
            -Infinity,
            Infinity,
          );
          if (!scan.roots.length) return false;
          const old = n.value ?? 0;
          n.value = scan.roots.reduce((a, b) => (Math.abs(b - old) < Math.abs(a - old) ? b : a));
        }
      } catch {
        return false;
      }
    }
    if (n.value === undefined || !Number.isFinite(n.value)) return false;
    values.set(n.id, n.value);
  }
  return true;
}

const changed = (a: SolutionGraph, b: SolutionGraph) => {
  const av = a.nodes.find((n) => n.id === a.answer)?.value;
  const bv = b.nodes.find((n) => n.id === b.answer)?.value;
  return (
    av !== undefined &&
    bv !== undefined &&
    Math.abs(av - bv) > 1e-9 * Math.max(Math.abs(av), 1e-300)
  );
};

const ALTERATIONS: readonly [RegExp, string][] = [
  [/\*/, "/"],
  [/\//, "*"],
  [/\^ ?2\b/, "^3"],
  [/ \+ /, " - "],
  [/ - /, " + "],
  [/\bsin\(/, "cos("],
];

/**
 * All applicable mutants of a graph. Mutations that would not change the
 * answer (scaling a zero, swapping equal values) are skipped: they plant no error.
 */
export function mutants(
  g: SolutionGraph,
  quantities: readonly Quantity[],
  kb: VerifierKnowledge,
): Mutant[] {
  const out: Mutant[] = [];
  const idx = (id: string) => g.nodes.findIndex((n) => n.id === id);
  const push = (kind: MutationKind, m: SolutionGraph, note: string, needChange = true) => {
    if (!needChange || changed(g, m)) out.push({ kind, graph: m, note });
  };
  const givens = g.nodes.filter((n) => n.kind === "given" && n.value !== undefined);

  for (const n of givens) {
    const i = idx(n.id);
    {
      const m = clone(g);
      m.nodes[i]!.value = n.value! * 1.1;
      if (propagate(m, i)) push("given_value_scaled", m, `${n.id} × 1.1`);
    }
    {
      const m = clone(g);
      m.nodes[i]!.value = -n.value!;
      if (propagate(m, i)) push("given_sign_flipped", m, `${n.id} negated`);
    }
    let scale = 1;
    try {
      scale = n.unit === undefined ? 1 : parseUnit(n.unit).scale;
    } catch {
      /* unreadable unit: treat as SI */
    }
    const q = quantities.find((x) => Math.abs(x.si - n.value! * scale) <= 1e-9 * Math.abs(x.si));
    if (
      q &&
      Math.abs(q.value - q.si) > 1e-9 * Math.abs(q.si) &&
      Math.abs(q.value - n.value!) > 1e-9 * Math.abs(q.value)
    ) {
      const m = clone(g);
      m.nodes[i]!.value = q.value;
      if (propagate(m, i)) push("unit_not_converted", m, `${n.id} left as ${q.value} ${q.unit}`);
    }
  }
  for (const [a, b] of givens.flatMap((x, k) => givens.slice(k + 1).map((y) => [x, y] as const))) {
    const da = dimOf(a.unit);
    const db = dimOf(b.unit);
    if (!da || !db || a.value === b.value) continue;
    const kind = sameDimension(da, db) ? "givens_swapped" : "givens_swapped_across_kinds";
    const m = clone(g);
    m.nodes[idx(a.id)]!.value = b.value;
    m.nodes[idx(b.id)]!.value = a.value;
    if (propagate(m, Math.min(idx(a.id), idx(b.id)))) push(kind, m, `${a.id} ↔ ${b.id}`);
  }
  for (const n of givens) {
    const d = dimOf(n.unit);
    const c = kb.constants.find(
      (x) => d && x.value !== n.value && sameDimension(dimOf(x.unit) ?? [9, 9, 9, 9, 9, 9, 9], d),
    );
    if (!c) continue;
    const m = clone(g);
    const i = idx(n.id);
    Object.assign(m.nodes[i]!, { kind: "constant", ref: c.id, value: c.value, unit: c.unit });
    if (propagate(m, i)) push("constant_misbound", m, `${n.id} bound to ${c.id}`);
  }
  for (const n of g.nodes.filter((x) => x.kind === "constant")) {
    const m = clone(g);
    const i = idx(n.id);
    m.nodes[i]!.value = n.value! * 1.02;
    if (propagate(m, i)) push("constant_wrong", m, `${n.id} × 1.02`);
  }

  const steps = g.nodes.filter((n) => n.kind === "formula" || n.kind === "compute");
  for (const n of steps) {
    const i = idx(n.id);
    const field = n.expr !== undefined ? "expr" : "equation";
    const src = n[field];
    if (src !== undefined)
      for (const [re, rep] of ALTERATIONS) {
        if (!re.test(src)) continue;
        const m = clone(g);
        (m.nodes[i] as SolutionNode)[field] = src.replace(re, rep);
        // Propagate from the step itself (index i - 1) so its own value is recomputed.
        if (propagate(m, i - 1)) {
          push("formula_altered", m, `${n.id}: ${src} → ${m.nodes[i]![field]}`);
          break;
        }
      }
    if (n.ref) {
      const f = kb.formulas.find((x) => x.id === n.ref);
      const alt = kb.formulas.find(
        (x) => x.id !== n.ref && f && x.defines === f.defines && x.subject === f.subject,
      );
      const other = alt ?? kb.formulas.find((x) => x.id !== n.ref && f && x.subject === f.subject);
      if (other) {
        const m = clone(g);
        m.nodes[i]!.ref = other.id;
        push("formula_ref_swapped", m, `${n.id} cites ${other.id}`, false);
      }
    }
    if (n.value !== undefined && n.value !== 0) {
      const m = clone(g);
      m.nodes[i]!.value = n.value * 1.001;
      push("step_value_perturbed", m, `${n.id} × 1.001`, false);
    }
    if (n.equation !== undefined && n.value !== undefined) {
      const eq = n.equation;
      const scope = new Map(
        n.inputs.map((x) => [x, g.nodes.find((y) => y.id === x)?.value ?? NaN] as const),
      );
      const scan = scanRoots(
        (x) => evalVerifierExpr(eq, new Map([...scope, [n.id, x]])),
        -Infinity,
        Infinity,
      );
      const other = scan.roots.find(
        (r) => Math.abs(r - n.value!) > 1e-6 * Math.max(1, Math.abs(r)),
      );
      if (other !== undefined) {
        const m = clone(g);
        m.nodes[i]!.value = other;
        if (propagate(m, i)) push("other_root", m, `${n.id} = ${other}`);
      }
    }
  }

  const ai = idx(g.answer);
  const ans = g.nodes[ai]!;
  if (ans.value !== undefined && ans.value !== 0) {
    {
      const m = clone(g);
      m.nodes[ai]!.value = ans.value * 1.05;
      push("answer_perturbed", m, "answer × 1.05");
    }
    {
      const r = Number(ans.value.toPrecision(2));
      if (r !== ans.value) {
        const m = clone(g);
        m.nodes[ai]!.value = r;
        push("answer_rounded", m, `answer ${ans.value} → ${r}`);
      }
    }
  }
  for (const n of g.nodes.filter((x) => x.id !== ans.inputs[0] && x.kind !== "answer")) {
    if (n.value === undefined || n.value === ans.value) continue;
    const m = clone(g);
    const a = m.nodes[ai]!;
    a.inputs = [n.id];
    a.expr = n.id;
    a.value = n.value;
    a.unit = n.unit;
    push("answer_wrong_node", m, `answer reports ${n.id}`);
  }
  {
    const nums = g.nodes.filter((x) => x.kind !== "answer" && x.value !== undefined);
    const [x, y] = nums;
    if (x && y) {
      const m = clone(g);
      const id = "mut_c";
      const v = x.value! * y.value!;
      m.nodes.splice(ai, 0, {
        id,
        kind: "compute",
        expr: `${x.id} * ${y.id}`,
        inputs: [x.id, y.id],
        value: v,
        unit: ans.unit,
        assumes: [],
      });
      const a = m.nodes[ai + 1]!;
      a.inputs = [id];
      a.expr = id;
      a.value = v;
      push("compute_inserted", m, `answer = ${x.id} * ${y.id} via a compute step`);
    }
  }
  {
    const src = g.nodes.find((x) => x.id === ans.inputs[0]);
    if (src?.kind === "formula") {
      const have = new Set(g.nodes.filter((x) => x.id !== src.id).map((x) => x.id));
      for (const f of kb.formulas) {
        if (f.id === src.ref) continue;
        const pre = f.subject === "mathematics" ? "mat" : "sci";
        const vars = f.variables.map((v) => v.symbol).filter((v) => v !== f.defines);
        if (!vars.length || !vars.every((v) => have.has(`${pre}_${v}`))) continue;
        let expr = f.expr;
        for (const v of [...vars].sort((p, q) => q.length - p.length))
          expr = expr.replace(new RegExp(`\\b${v}\\b`, "g"), `${pre}_${v}`);
        const m = clone(g);
        const i = idx(src.id);
        Object.assign(m.nodes[i]!, {
          ref: f.id,
          expr,
          inputs: vars.map((v) => `${pre}_${v}`),
        });
        delete m.nodes[i]!.equation;
        if (propagate(m, i - 1)) {
          push("foreign_formula", m, `${src.id} computed with ${f.id}`);
          break;
        }
      }
    }
  }
  {
    const relabel: Readonly<Record<string, string>> = {
      m: "cm",
      s: "min",
      "m/s": "km/h",
      kg: "g",
      J: "kJ",
      "1": "%",
      rad: "deg",
    };
    const to = ans.unit ? (relabel[ans.unit] ?? "1") : "m";
    if (to === ans.unit) return out;
    const m = clone(g);
    m.nodes[ai]!.unit = to;
    push("answer_unit_relabelled", m, `answer unit ${ans.unit} → ${to}`, false);
  }
  return out;
}
