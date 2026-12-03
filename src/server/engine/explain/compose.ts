/**
 * EIE-05 composer (P1-M5): a step-by-step explanation built only from a
 * solution graph that EIE-04 verified. Deterministic templates over the graph
 * and the Knowledge Layer; no language model (G-2 is pending), so every
 * sentence is traceable to the nodes it cites.
 *
 * An explanation is never authoritative here: `authoritative` stays false
 * until EIE-05 meets its release gate (faithfulness 100 %, reviewer
 * acceptance ≥ 90 %, docs/PHASE1_APPROVAL.md §2), and then only with human
 * review. Faithfulness is checked separately by faithfulness.ts.
 */
import type { Explanation, SolutionGraph, SolutionNode, Verdict } from "../qr/types.ts";

export const COMPOSER_VERSION = "eie-05/1";

export type ExplainFormula = {
  readonly id: string;
  readonly name: string;
  readonly subject: string;
  readonly defines: string;
  readonly expr: string;
  readonly variables: readonly { readonly symbol: string; readonly meaning: string }[];
};
export type ExplainConstant = {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
};
export type ExplainMisconception = {
  readonly id: string;
  readonly formula?: string;
  readonly belief: string;
  readonly correction: string;
};
export type ExplainKnowledge = {
  readonly formulas: readonly ExplainFormula[];
  readonly constants: readonly ExplainConstant[];
  readonly misconceptions: readonly ExplainMisconception[];
};

export type ComposeResult =
  | { readonly ok: true; readonly explanation: Explanation }
  | { readonly ok: false; readonly reason: string };

/** Four significant figures; powers of ten written as "× 10^k". */
export function formatNumber(v: number): string {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-3 && a < 1e6) return String(Number(v.toPrecision(4)));
  const [m, e] = v.toExponential(3).split("e");
  return `${String(Number(m))} × 10^${Number(e)}`;
}

const prefixOf = (subject: string) => (subject === "mathematics" ? "mat" : "sci");
const symbolOf = (id: string) => id.replace(/^(?:sci|mat)_/, "");
const unitText = (u: string | undefined) => (u && u !== "1" ? ` ${u}` : "");

/** An engine expression made readable: "*" as "×", ids as symbols or values. */
function render(expr: string, name: (id: string) => string): string {
  // Space the operators first, then put names in, so a value's own "× 10^-11" stays intact.
  const spaced = expr
    .replace(/\s*\*\s*/g, " × ")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/(?<=[\w)])\s*([+-])\s*/g, " $1 ")
    .trim();
  return spaced.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (w) => (/^(?:sci|mat)_/.test(w) ? name(w) : w));
}

/**
 * Compose an explanation of `graph`. Refuses unless `verdict` is EIE-04's
 * "verified" verdict for this graph: explanations are never built from an
 * unverified or refuted solution.
 */
export function composeExplanation(
  graph: SolutionGraph,
  verdict: Verdict | undefined,
  kb: ExplainKnowledge,
): ComposeResult {
  if (verdict?.status !== "verified")
    return { ok: false, reason: "explanations are built only from a verified solution" };
  const formulas = new Map(kb.formulas.map((f) => [f.id, f]));
  const constants = new Map(kb.constants.map((c) => [c.id, c]));
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));

  /** What a node stands for, from the formula that uses or defines it. */
  const meaning = (id: string): string | undefined => {
    for (const n of graph.nodes) {
      const f = n.kind === "formula" && n.ref ? formulas.get(n.ref) : undefined;
      if (!f || (n.id !== id && !n.inputs.includes(id))) continue;
      const v = f.variables.find((x) => `${prefixOf(f.subject)}_${x.symbol}` === id);
      if (v) return v.meaning;
    }
    return undefined;
  };
  /** A value inside an expression: in brackets when negative or written with a power of ten. */
  const value = (n: SolutionNode) => {
    const t = formatNumber(n.value ?? NaN);
    return /^-|×/.test(t) ? `(${t})` : t;
  };

  const steps: { text: string; nodes: string[] }[] = [];
  for (const n of graph.nodes) {
    if (n.value === undefined && n.kind !== "answer") continue;
    const sym = symbolOf(n.id);
    switch (n.kind) {
      case "given": {
        const what = meaning(n.id);
        steps.push({
          text: `Given${what ? ` ${what}` : ""}: ${sym} = ${formatNumber(n.value!)}${unitText(n.unit)}.`,
          nodes: [n.id],
        });
        break;
      }
      case "constant": {
        const c = n.ref ? constants.get(n.ref) : undefined;
        if (!c)
          return { ok: false, reason: `constant ${n.ref ?? n.id} is not in the Knowledge Layer` };
        steps.push({
          text: `Take the ${c.name}: ${sym} = ${formatNumber(n.value!)}${unitText(n.unit)}.`,
          nodes: [n.id],
        });
        break;
      }
      case "lookup":
        return { ok: false, reason: "lookup steps are not explained yet" };
      case "compute":
        return { ok: false, reason: "compute steps are not explained yet" };
      case "formula": {
        const f = n.ref ? formulas.get(n.ref) : undefined;
        if (!f)
          return { ok: false, reason: `formula ${n.ref ?? n.id} is not in the Knowledge Layer` };
        const law = `${f.defines} = ${render(f.expr, symbolOf)}`;
        const what = meaning(n.id);
        if (n.expr !== undefined) {
          // A value raised to a power is bracketed, so "(10)^2" never reads as a power of ten.
          // A value after a unary minus is bracketed: "-(3)", never "-3" for b = 3.
          const unary = n.expr.replace(/(^|[(,*/^+\-]\s*)-\s*([A-Za-z_][A-Za-z0-9_]*)/g, "$1-[$2]");
          const substituted = render(
            unary.replace(/([A-Za-z_][A-Za-z0-9_]*)\s*\^/g, "[$1]^"),
            (id) => {
              const m = byId.get(id);
              return m ? value(m) : id;
            },
          )
            .replace(/\[([^\]]+)\]\^/g, (_, v: string) => (v.startsWith("(") ? `${v}^` : `(${v})^`))
            .replace(/-\[([^\]]+)\]/g, (_, v: string) => (v.startsWith("(") ? `-${v}` : `-(${v})`));
          steps.push({
            text: `Use ${f.name}: ${law}. Substituting, ${sym} = ${substituted} = ${formatNumber(n.value!)}${unitText(n.unit)}${what ? `, the ${what}` : ""}.`,
            nodes: [n.id, ...n.inputs],
          });
        } else {
          const known = n.inputs
            .map((id) => byId.get(id))
            .filter((m): m is SolutionNode => !!m)
            .map((m) => `${symbolOf(m.id)} = ${formatNumber(m.value!)}${unitText(m.unit)}`)
            .join(", ");
          steps.push({
            text: `Use ${f.name}: ${law}. With ${known}, solve it for ${sym}: ${sym} = ${formatNumber(n.value!)}${unitText(n.unit)}${what ? `, the ${what}` : ""}.`,
            nodes: [n.id, ...n.inputs],
          });
        }
        break;
      }
      case "answer": {
        const src = byId.get(n.inputs[0] ?? "");
        if (!src || n.value === undefined)
          return { ok: false, reason: "the answer does not report a computed node" };
        const what = meaning(src.id);
        steps.push({
          text: `So the ${what ?? "answer"} is ${formatNumber(n.value)}${unitText(n.unit)}.`,
          nodes: [n.id, src.id],
        });
        break;
      }
    }
  }
  const refs = new Set(graph.nodes.flatMap((n) => (n.kind === "formula" && n.ref ? [n.ref] : [])));
  const misconceptions = kb.misconceptions
    .filter((m) => m.formula && refs.has(m.formula))
    .map((m) => `A common mistake: ${m.belief} ${m.correction}`.replace(/\s+/g, " ").trim());
  return { ok: true, explanation: { steps, misconceptions, authoritative: false } };
}
