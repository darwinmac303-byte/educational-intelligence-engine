/**
 * Dimensional analysis over engine expressions. Used to check every formula
 * in the Knowledge Layer (its expression must have the dimension of the
 * quantity it defines) and, in EIE-04, every solution step.
 */
import { parse, type Node } from "../engine/expr/parser.ts";
import { parseUnit, sameDimension, type Dimension } from "../engine/units.ts";

export type DimResult = { ok: true; dim: Dimension } | { ok: false; message: string };

const ZERO: Dimension = [0, 0, 0, 0, 0, 0, 0];
const isZero = (d: Dimension) => d.every((x) => x === 0);
const add = (a: Dimension, b: Dimension, k = 1): Dimension =>
  a.map((x, i) => x + k * (b[i] ?? 0)) as unknown as Dimension;
const scale = (a: Dimension, k: number): Dimension => a.map((x) => x * k) as unknown as Dimension;

const DIMENSIONLESS_FNS = new Set([
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "sinh",
  "cosh",
  "tanh",
  "exp",
  "ln",
  "log",
  "log10",
  "log2",
  "deg",
  "rad",
]);
const SAME_FNS = new Set(["abs", "floor", "ceil", "round"]);

/** Constant numeric value of a node, if it has no variables (for exponents). */
function constantValue(n: Node): number | null {
  switch (n.kind) {
    case "num":
      return n.value;
    case "neg": {
      const v = constantValue(n.arg);
      return v === null ? null : -v;
    }
    case "bin": {
      const a = constantValue(n.left);
      const b = constantValue(n.right);
      if (a === null || b === null) return null;
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      if (n.op === "/") return a / b;
      return a ** b;
    }
    default:
      return null;
  }
}

export function dimensionOf(
  expr: string | Node,
  dims: Readonly<Record<string, Dimension>>,
): DimResult {
  const fail = (message: string): DimResult => ({ ok: false, message });
  const walk = (n: Node): DimResult => {
    switch (n.kind) {
      case "num":
        return { ok: true, dim: ZERO };
      case "var": {
        if (n.name === "pi" || n.name === "e") return { ok: true, dim: ZERO };
        const d = dims[n.name];
        return d ? { ok: true, dim: d } : fail(`no unit for ${n.name}`);
      }
      case "neg":
        return walk(n.arg);
      case "bin": {
        const a = walk(n.left);
        if (!a.ok) return a;
        if (n.op === "^") {
          const k = constantValue(n.right);
          if (k === null) {
            const b = walk(n.right);
            if (!b.ok) return b;
            if (!isZero(a.dim) || !isZero(b.dim))
              return fail("a variable exponent needs a dimensionless base and exponent");
            return { ok: true, dim: ZERO };
          }
          return { ok: true, dim: scale(a.dim, k) };
        }
        const b = walk(n.right);
        if (!b.ok) return b;
        if (n.op === "*") return { ok: true, dim: add(a.dim, b.dim) };
        if (n.op === "/") return { ok: true, dim: add(a.dim, b.dim, -1) };
        if (!sameDimension(a.dim, b.dim))
          return fail(`adding or subtracting unlike dimensions [${a.dim}] and [${b.dim}]`);
        return { ok: true, dim: a.dim };
      }
      case "call": {
        const args = n.args.map(walk);
        for (const r of args) if (!r.ok) return r;
        const ds = args.map((r) => (r as { ok: true; dim: Dimension }).dim);
        if (DIMENSIONLESS_FNS.has(n.fn)) {
          if (ds.some((d) => !isZero(d))) return fail(`${n.fn} needs a dimensionless argument`);
          return { ok: true, dim: ZERO };
        }
        if (n.fn === "sqrt") return { ok: true, dim: scale(ds[0]!, 0.5) };
        if (n.fn === "cbrt") return { ok: true, dim: scale(ds[0]!, 1 / 3) };
        if (SAME_FNS.has(n.fn)) return { ok: true, dim: ds[0]! };
        if (n.fn === "min" || n.fn === "max" || n.fn === "atan2") {
          if (!sameDimension(ds[0]!, ds[1]!)) return fail(`${n.fn} of unlike dimensions`);
          return { ok: true, dim: n.fn === "atan2" ? ZERO : ds[0]! };
        }
        return fail(`unknown function ${n.fn}`);
      }
    }
  };
  try {
    return walk(typeof expr === "string" ? parse(expr) : expr);
  } catch (e) {
    return fail((e as Error).message);
  }
}

/** Dimension of a unit string; "1" means dimensionless. */
export function unitDimension(unit: string): Dimension {
  return unit.trim() === "1" ? ZERO : parseUnit(unit).dim;
}
