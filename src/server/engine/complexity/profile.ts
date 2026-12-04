/**
 * EIE-06 complexity profile (P1-M6). Describes how much work a solved
 * question takes, read off its solution graph (EIE-03) and the Knowledge
 * Layer. Every feature is a count a person can check by hand.
 *
 * The profile is a description, not a difficulty label. `score` is a
 * provisional composite with hand-set weights; it is not used for
 * difficulty labels or adaptive selection until EIE-06 meets its gate
 * (Spearman ≥ 0.6 with an expert order, docs/PHASE1_APPROVAL.md §2), and
 * the expert order needs appointed human reviewers
 * (docs/phase1/EIE-06_RANKING_DESIGN.md).
 *
 * Features:
 *   steps            derived nodes: each formula, compute or lookup step
 *   formulaCount     distinct Knowledge Layer formulas used
 *   distinctConcepts distinct concepts of those formulas (and of the QR)
 *   algebraicDepth   the deepest single step: operator nesting of its
 *                    expression, +2 when the formula must be rearranged
 *                    (solved for an input), +1 more when the rearranged
 *                    equation is not linear in the unknown (a quadratic,
 *                    the unknown in a denominator, a root or a function)
 *   unitConversions  stated quantities the solution uses whose unit has
 *                    another scale or offset than the formula variable's
 *                    unit (mL for a volume in L, g for a mass in kg, °C
 *                    for K); angles in degrees are not counted. A quantity
 *                    is matched to a given node by value (in SI) AND
 *                    dimension, one to one, so a distractor of another
 *                    dimension never counts
 */
import type { Node } from "../expr/parser.ts";
import { parse } from "../expr/parser.ts";
import { polyDegree } from "../cas/numeric.ts";
import { parseUnit, sameDimension } from "../units.ts";
import type { Complexity, Quantity, SolutionGraph } from "../qr/types.ts";

export const COMPLEXITY_VERSION = "eie-06/2";

/** Provisional weights. Hand-set, not fitted: see the module comment. */
export const PROVISIONAL_WEIGHTS = {
  steps: 1,
  distinctConcepts: 0.5,
  algebraicDepth: 0.5,
  unitConversions: 0.5,
} as const;

export type ComplexityKnowledge = {
  readonly formulas: readonly { readonly id: string; readonly concepts: readonly string[] }[];
};

export type ComplexityInput = {
  readonly graph: SolutionGraph;
  /** EIE-01 quantities of the question, for unit conversions. */
  readonly quantities?: readonly Quantity[];
  /** Concepts EIE-02 tagged on the question, if any. */
  readonly concepts?: readonly string[];
};

export type ComplexityResult =
  | { readonly ok: true; readonly complexity: Complexity; readonly reasons: readonly string[] }
  | { readonly ok: false; readonly reason: string };

/** Operator and function nesting of an expression; a bare value or name is 0. */
export function nesting(n: Node): number {
  switch (n.kind) {
    case "num":
    case "var":
      return 0;
    case "neg":
      return nesting(n.arg);
    case "bin":
      return 1 + Math.max(nesting(n.left), nesting(n.right));
    case "call":
      return 1 + Math.max(0, ...n.args.map(nesting));
  }
}

const OFFSET_UNITS = new Set(["degC", "degF"]);

export function complexityProfile(
  input: ComplexityInput,
  kb: ComplexityKnowledge,
): ComplexityResult {
  const { graph } = input;
  const formulas = new Map(kb.formulas.map((f) => [f.id, f]));
  const reasons: string[] = [];

  const derived = graph.nodes.filter(
    (n) => n.kind === "formula" || n.kind === "compute" || n.kind === "lookup",
  );
  const steps = derived.length;
  if (!steps) return { ok: false, reason: "the graph has no step to profile" };

  const refs = new Set(derived.flatMap((n) => (n.kind === "formula" && n.ref ? [n.ref] : [])));
  for (const r of refs)
    if (!formulas.has(r))
      return { ok: false, reason: `formula ${r} is not in the Knowledge Layer` };
  const formulaCount = refs.size;
  const concepts = new Set([
    ...[...refs].flatMap((r) => formulas.get(r)!.concepts),
    ...(input.concepts ?? []),
  ]);

  let algebraicDepth = 0;
  for (const n of derived) {
    const src = n.expr ?? n.equation;
    if (src === undefined) continue;
    let tree: Node;
    try {
      tree = parse(src);
    } catch {
      return { ok: false, reason: `step ${n.id} has an expression the parser cannot read` };
    }
    let d = nesting(tree);
    if (n.expr === undefined && n.equation !== undefined) {
      d += 2;
      const deg = polyDegree(tree, n.id);
      if (deg === undefined || deg >= 2) d += 1;
    }
    if (d > algebraicDepth) {
      algebraicDepth = d;
    }
  }

  // A stated quantity is used when a given node carries its value. Given nodes are in the
  // formula variable's unit (L, mol/L, …), so compare in SI. A conversion is a stated unit
  // with another scale or offset than the variable's own unit: mL for a volume in L counts,
  // and so does g for a mass in kg. Angles do not count: a student uses sin 30° as written.
  const givens = graph.nodes.filter((n) => n.kind === "given" && n.value !== undefined);
  const scaleOf = (u: string | undefined) => {
    try {
      return parseUnit(u ?? "1").scale;
    } catch {
      return undefined;
    }
  };
  const ANGLES = new Set(["deg", "rad"]);
  // Relative tolerance only: pC and pF values, or nm and pm scales, must not "match".
  const close = (a: number, b: number) =>
    a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
  const dimOk = (gUnit: string | undefined, qUnit: string) => {
    if (OFFSET_UNITS.has(qUnit)) return gUnit === "K";
    try {
      return sameDimension(parseUnit(gUnit ?? "1").dim, parseUnit(qUnit).dim);
    } catch {
      return false;
    }
  };
  // One to one: each given node accounts for at most one stated quantity.
  const free = new Set(givens.map((g) => g.id));
  const conversions: Quantity[] = [];
  for (const q of input.quantities ?? []) {
    const g = givens.find((x) => {
      if (!free.has(x.id) || !dimOk(x.unit, q.unit)) return false;
      if (x.unit === "K" && OFFSET_UNITS.has(q.unit)) return close(x.value!, q.si);
      const s = scaleOf(x.unit);
      return s !== undefined && close(x.value! * s, q.si);
    });
    if (!g) continue;
    free.delete(g.id);
    if (ANGLES.has(q.unit) && ANGLES.has(g.unit ?? "")) continue;
    const offset = OFFSET_UNITS.has(q.unit) && g.unit !== q.unit;
    const qs = scaleOf(q.unit);
    const gs = scaleOf(g.unit);
    if (offset || (q.unit !== g.unit && qs !== undefined && gs !== undefined && !close(qs, gs)))
      conversions.push(q);
  }
  const unitConversions = conversions.length;

  if (steps) reasons.push(`${steps} step${steps === 1 ? "" : "s"}`);
  if (formulaCount) reasons.push(`${formulaCount} formula${formulaCount === 1 ? "" : "s"}`);
  if (concepts.size) reasons.push(`${concepts.size} concept${concepts.size === 1 ? "" : "s"}`);
  if (derived.some((n) => n.expr === undefined && n.equation !== undefined))
    reasons.push("a formula must be rearranged");
  if (unitConversions)
    reasons.push(
      `${unitConversions} unit conversion${unitConversions === 1 ? "" : "s"} (${conversions.map((q) => q.unit).join(", ")})`,
    );

  const w = PROVISIONAL_WEIGHTS;
  const score =
    w.steps * steps +
    w.distinctConcepts * concepts.size +
    w.algebraicDepth * algebraicDepth +
    w.unitConversions * unitConversions;
  return {
    ok: true,
    complexity: {
      steps,
      distinctConcepts: concepts.size,
      formulaCount,
      algebraicDepth,
      unitConversions,
      score: Math.round(score * 100) / 100,
    },
    reasons,
  };
}
