/**
 * EIE symbolic interface (ADR-029) and its in-house implementation.
 *
 * Every operation returns a typed result or an abstention with a reason;
 * nothing throws for unsupported input. What is checked before a result is
 * returned:
 *   - derivatives against central differences; antiderivatives by
 *     differentiating them back (a rule bug becomes an abstention);
 *   - definite integrals: adaptive Simpson must agree with Gauss–Legendre at
 *     two resolutions, and 1/f must have no sign change (a pole) on [a, b];
 *   - limits: extrapolation along two unrelated sequences must agree;
 *   - polynomial roots: each root is back-substituted; `complete` is false
 *     unless every root was accounted for.
 * These are numerical checks, not proofs: a result can still be wrong
 * (e.g. a limit of a function that oscillates on both sequences alike), and
 * EIE-04 must re-check every value used in an answer.
 */
import { evaluateNode } from "../expr/evaluate.ts";
import { ExprError, freeVariables, parse, type Node } from "../expr/parser.ts";
import { equivalent as numericEquivalent, type Equivalence } from "../symbolic.ts";
import { differentiate as diffRules } from "./diff.ts";
import { antiderivative } from "./integrate.ts";
import {
  at,
  numericLimit,
  polyCoefficients,
  polyDegree,
  polyRealRootsChecked,
  quadrature,
  scanRoots,
} from "./numeric.ts";
import { print } from "./print.ts";

export type CasResult<T> =
  | { readonly ok: true; readonly value: T; readonly method: string }
  | { readonly ok: false; readonly reason: string };

export type Roots = {
  readonly roots: readonly number[];
  /** True when every real root is guaranteed found (polynomials); false for an interval scan. */
  readonly complete: boolean;
};

export type Domain = readonly [number, number];

export interface SymbolicEngine {
  readonly name: string;
  differentiate(expr: string, x: string): CasResult<string>;
  antiderivative(expr: string, x: string): CasResult<string>;
  definiteIntegral(expr: string, x: string, a: number, b: number): CasResult<number>;
  /**
   * Real roots of expr = 0 (expr may contain no other variable). Polynomials
   * of degree ≤ 6 are solved over all reals, then limited to `interval` if
   * given; anything else is scanned on `interval` (default [-100, 100]) with
   * `complete: false`.
   */
  solve(expr: string, x: string, interval?: Domain): CasResult<Roots>;
  limit(
    expr: string,
    x: string,
    point: number | "inf" | "-inf",
    side?: "both" | "left" | "right",
  ): CasResult<number>;
  /** Equal as functions over the given domains (numerical identity testing). */
  equivalent(
    a: string,
    b: string,
    domains?: Readonly<Record<string, Domain>>,
  ): CasResult<Equivalence>;
}

const fail = (reason: string) => ({ ok: false as const, reason });
const MAX_EXPR = 2000;

function parsed(expr: string): Node | string {
  if (expr.length > MAX_EXPR) return "expression too long";
  try {
    return parse(expr);
  } catch (e) {
    return e instanceof ExprError ? `does not parse: ${e.message}` : "does not parse";
  }
}

function defined(n: Node, scope: Record<string, number>): boolean {
  try {
    evaluateNode(n, scope);
    return true;
  } catch {
    return false;
  }
}

function otherVariables(f: Node, x: string): string | undefined {
  const others = [...freeVariables(f)].filter((n) => n !== x);
  return others.length ? `free variables other than ${x}: ${others.join(", ")}` : undefined;
}

const SAMPLE = [0.37, 0.81, 1.23, 1.71, 2.29, -0.63, -1.37];

/** Checks f' against a central difference at the sample points where both are defined. */
function derivativeAgrees(f: Node, df: Node, x: string): boolean {
  let checked = 0;
  // Other symbols (u, a, …) get fixed, unremarkable values.
  const others = Object.fromEntries(
    [...freeVariables(f)].filter((n) => n !== x).map((n, i) => [n, 1.1 + 0.37 * i]),
  );
  for (const t of SAMPLE) {
    const h = 1e-5 * Math.max(1, Math.abs(t));
    let want: number;
    let got: number;
    try {
      want =
        (evaluateNode(f, { ...others, [x]: t + h }) - evaluateNode(f, { ...others, [x]: t - h })) /
        (2 * h);
      got = evaluateNode(df, { ...others, [x]: t });
    } catch {
      continue;
    }
    checked++;
    if (Math.abs(want - got) > 1e-4 * Math.max(1, Math.abs(want))) return false;
  }
  return checked >= 3;
}

export const inHouseEngine: SymbolicEngine = {
  name: "eie-cas/2",

  differentiate(expr, x) {
    const f = parsed(expr);
    if (typeof f === "string") return fail(f);
    try {
      const df = diffRules(f, x);
      if (!derivativeAgrees(f, df, x)) return fail("derivative failed its numeric self-check");
      return { ok: true, value: print(df), method: "rules" };
    } catch (e) {
      return fail(e instanceof Error ? e.message : "unsupported");
    }
  },

  antiderivative(expr, x) {
    const f = parsed(expr);
    if (typeof f === "string") return fail(f);
    try {
      const F = antiderivative(f, x);
      const back = diffRules(F, x);
      // Check on both sides of 0 where defined: ln|x| etc.
      const vars = [...freeVariables(f)];
      const doms = Object.fromEntries(
        vars.map((n) => [n, n === x ? ([-3, 3] as const) : ([0.5, 2] as const)]),
      );
      const eq = numericEquivalent(back, f, { domains: doms, samples: 12 });
      if (eq !== "equivalent") return fail("antiderivative failed its check by differentiation");
      return { ok: true, value: print(F), method: "table" };
    } catch (e) {
      return fail(e instanceof Error ? e.message : "unsupported");
    }
  },

  definiteIntegral(expr, x, a, b) {
    const f = parsed(expr);
    if (typeof f === "string") return fail(f);
    if (!Number.isFinite(a) || !Number.isFinite(b))
      return fail("improper integrals are not supported");
    const stray = otherVariables(f, x);
    if (stray) return fail(stray);
    const val = quadrature(at(f, x), a, b);
    if (val === undefined)
      return fail("integrand is not finite on the interval, or the quadrature checks disagree");
    return { ok: true, value: val, method: "adaptive Simpson, cross-checked by Gauss–Legendre" };
  },

  solve(expr, x, interval) {
    const f = parsed(expr);
    if (typeof f === "string") return fail(f);
    const stray = otherVariables(f, x);
    if (stray) return fail(stray);
    const deg = polyDegree(f, x);
    if (deg !== undefined && deg >= 1 && deg <= 6) {
      const c = polyCoefficients(f, x, deg);
      if (c) {
        const r = polyRealRootsChecked(c);
        if (!r.complete) return fail("could not resolve every root of the polynomial");
        // With an interval, `complete` means every real root inside it is listed.
        const roots = interval
          ? r.roots.filter((t) => t >= interval[0] && t <= interval[1])
          : r.roots;
        return {
          ok: true,
          value: { roots, complete: r.complete },
          method: `polynomial degree ${deg}`,
        };
      }
    }
    const [lo, hi] = interval ?? [-100, 100];
    const g = at(f, x);
    const roots = scanRoots(g, lo, hi);
    return {
      ok: true,
      value: { roots, complete: false },
      method: `sign-change scan on [${lo}, ${hi}]`,
    };
  },

  limit(expr, x, point, side = "both") {
    const f = parsed(expr);
    if (typeof f === "string") return fail(f);
    const stray = otherVariables(f, x);
    if (stray) return fail(stray);
    const val = numericLimit(at(f, x), point, side);
    if (val === undefined)
      return fail("no limit found numerically (it may not exist or be infinite)");
    return { ok: true, value: val, method: "numeric extrapolation" };
  },

  equivalent(a, b, domains) {
    const na = parsed(a);
    const nb = parsed(b);
    if (typeof na === "string") return fail(na);
    if (typeof nb === "string") return fail(nb);
    // A point where exactly one side is defined means the two differ on the domain
    // (ln(x^2) vs 2 ln(x) for x < 0), which plain identity testing would skip.
    const vars = [...new Set([...freeVariables(na), ...freeVariables(nb)])].sort();
    let seed = 20261203;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 64; i++) {
      const scope: Record<string, number> = {};
      for (const name of vars) {
        const [lo, hi] = domains?.[name] ?? [0.1, 3];
        scope[name] = lo + (hi - lo) * rand();
      }
      const da = defined(na, scope);
      const db = defined(nb, scope);
      if (da !== db) return { ok: true, value: "not_equivalent", method: "domain mismatch" };
    }
    const eq = numericEquivalent(na, nb, { ...(domains ? { domains } : {}), samples: 16 });
    return { ok: true, value: eq, method: "numeric identity testing" };
  },
};

export { print as printExpression } from "./print.ts";
