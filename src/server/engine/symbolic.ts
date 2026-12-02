import { evaluateNode } from "./expr/evaluate.ts";
import { freeVariables, parse, type Node } from "./expr/parser.ts";

export type Equivalence = "equivalent" | "not_equivalent" | "undetermined";

/** Deterministic PRNG so equivalence checks are reproducible (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type EquivalenceOptions = {
  /** Sample points that must agree. */
  readonly samples?: number;
  /** Variable domains; default (0.1, 3) keeps logs and roots real. */
  readonly domains?: Readonly<Record<string, readonly [number, number]>>;
  readonly relTol?: number;
  readonly seed?: number;
};

/**
 * Tests whether two expressions are equal as functions by evaluating both
 * at random points (Schwartz–Zippel style identity testing). Points where
 * either side is undefined are skipped; too few usable points gives
 * `undetermined` rather than a guess.
 */
export function equivalent(
  a: string | Node,
  b: string | Node,
  opts: EquivalenceOptions = {},
): Equivalence {
  const na = typeof a === "string" ? parse(a) : a;
  const nb = typeof b === "string" ? parse(b) : b;
  const vars = [...new Set([...freeVariables(na), ...freeVariables(nb)])].sort();
  const samples = opts.samples ?? 12;
  const relTol = opts.relTol ?? 1e-9;
  const rand = rng(opts.seed ?? 20261202);

  let usable = 0;
  for (let attempt = 0; attempt < samples * 4 && usable < samples; attempt++) {
    const scope: Record<string, number> = {};
    for (const v of vars) {
      const [lo, hi] = opts.domains?.[v] ?? [0.1, 3];
      scope[v] = lo + (hi - lo) * rand();
    }
    let x: number;
    let y: number;
    try {
      x = evaluateNode(na, scope);
      y = evaluateNode(nb, scope);
    } catch {
      continue;
    }
    usable++;
    const scale = Math.max(1, Math.abs(x), Math.abs(y));
    if (Math.abs(x - y) > relTol * scale) return "not_equivalent";
  }
  return usable >= Math.min(samples, 4) ? "equivalent" : "undetermined";
}
