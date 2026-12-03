import { evaluateNode } from "../expr/evaluate.ts";
import { freeVariables, type Node } from "../expr/parser.ts";

/** f(x) with every other variable fixed; NaN where f is undefined. */
export function at(f: Node, x: string, scope: Readonly<Record<string, number>> = {}) {
  return (t: number): number => {
    try {
      return evaluateNode(f, { ...scope, [x]: t });
    } catch {
      return NaN;
    }
  };
}

// ------------------------------------------------------------ polynomials

/** Structural degree in x if f is a polynomial in x, else undefined. */
export function polyDegree(f: Node, x: string): number | undefined {
  switch (f.kind) {
    case "num":
      return 0;
    case "var":
      return f.name === x ? 1 : 0;
    case "neg":
      return polyDegree(f.arg, x);
    case "call":
      return freeVariables(f).has(x) ? undefined : 0;
    case "bin": {
      const a = polyDegree(f.left, x);
      const b = polyDegree(f.right, x);
      if (a === undefined || b === undefined) return undefined;
      switch (f.op) {
        case "+":
        case "-":
          return Math.max(a, b);
        case "*":
          return a + b;
        case "/":
          return b === 0 ? a : undefined;
        case "^": {
          if (b !== 0) return undefined;
          if (a === 0) return 0;
          const e = f.right.kind === "num" ? f.right.value : NaN;
          return Number.isInteger(e) && e >= 0 ? a * e : undefined;
        }
      }
    }
  }
}

/**
 * Exact coefficients (low → high) of f as a polynomial in x, by expanding the
 * expression tree; undefined if f is not a polynomial in x with numeric
 * coefficients. No fitting and no rounding to integers, so SI-scale
 * coefficients such as 1.6e-19 survive.
 */
export function polyExpand(f: Node, x: string): number[] | undefined {
  // Each coefficient travels with the size of the terms that produced it, so a
  // leading coefficient is dropped only when it is cancellation noise
  // ((x+1)^2 - x^2), never because it is small next to the others (1e-9 x^2).
  type P = { c: number[]; m: number[] };
  const add = (a: P, b: P, sign = 1): P => {
    const n = Math.max(a.c.length, b.c.length);
    return {
      c: Array.from({ length: n }, (_, i) => (a.c[i] ?? 0) + sign * (b.c[i] ?? 0)),
      m: Array.from({ length: n }, (_, i) => (a.m[i] ?? 0) + (b.m[i] ?? 0)),
    };
  };
  const conv = (a: number[], b: number[], abs: boolean) => {
    const out = new Array<number>(a.length + b.length - 1).fill(0);
    a.forEach((p, i) => b.forEach((q, j) => (out[i + j]! += abs ? Math.abs(p * q) : p * q)));
    return out;
  };
  const mul = (a: P, b: P): P => ({ c: conv(a.c, b.c, false), m: conv(a.m, b.m, true) });
  const constant = (v: number): P => ({ c: [v], m: [Math.abs(v)] });
  const rec = (n: Node): P | undefined => {
    switch (n.kind) {
      case "num":
        return constant(n.value);
      case "var":
        return n.name === x ? { c: [0, 1], m: [0, 1] } : undefined;
      case "neg": {
        const a = rec(n.arg);
        return a && { c: a.c.map((c) => -c), m: a.m };
      }
      case "call": {
        if (freeVariables(n).size) return undefined;
        const v = at(n, x)(0);
        return Number.isFinite(v) ? constant(v) : undefined;
      }
      case "bin": {
        const a = rec(n.left);
        const b = rec(n.right);
        if (!a || !b) return undefined;
        switch (n.op) {
          case "+":
            return add(a, b);
          case "-":
            return add(a, b, -1);
          case "*":
            return mul(a, b);
          case "/": {
            if (b.c.length !== 1 || b.c[0] === 0) return undefined;
            const d = b.c[0]!;
            return { c: a.c.map((c) => c / d), m: a.m.map((m) => m / Math.abs(d)) };
          }
          case "^": {
            if (b.c.length !== 1) return undefined;
            const e = b.c[0]!;
            if (a.c.length === 1) {
              const v = a.c[0]! ** e;
              return Number.isFinite(v) ? constant(v) : undefined;
            }
            if (!Number.isInteger(e) || e < 0 || e > 12) return undefined;
            let out: P = constant(1);
            for (let i = 0; i < e; i++) out = mul(out, a);
            return out;
          }
        }
      }
    }
  };
  const p = rec(f);
  if (!p) return undefined;
  const { c, m } = p;
  while (c.length > 1 && Math.abs(c[c.length - 1]!) <= 1e-13 * m[c.length - 1]!) {
    c.pop();
    m.pop();
  }
  return c;
}

/** Coefficients c[0..n] of a polynomial of degree ≤ n (exact expansion), padded to n + 1. */
export function polyCoefficients(f: Node, x: string, n: number): number[] | undefined {
  const c = polyExpand(f, x);
  if (!c || c.length - 1 > n) return undefined;
  return [...c, ...new Array<number>(n + 1 - c.length).fill(0)];
}

/** All complex roots of a polynomial (Durand–Kerner); coefficients low → high. */
function allRoots(c: number[]): [number, number][] {
  const n = c.length - 1;
  const lead = c[n]!;
  const a = c.map((x) => x / lead);
  // Start on a circle of the Cauchy-bound radius so tiny or huge roots are reached.
  const R = 1 + Math.max(...a.slice(0, n).map(Math.abs));
  let z: [number, number][] = Array.from({ length: n }, (_, k) => {
    const r = R * (0.4 + (0.6 * k) / n);
    const th = (2 * Math.PI * k) / n + 0.4;
    return [r * Math.cos(th), r * Math.sin(th)];
  });
  const mul = (p: [number, number], q: [number, number]): [number, number] => [
    p[0] * q[0] - p[1] * q[1],
    p[0] * q[1] + p[1] * q[0],
  ];
  const evalP = (w: [number, number]): [number, number] => {
    let s: [number, number] = [1, 0];
    for (let j = n - 1; j >= 0; j--) s = [mul(s, w)[0] + a[j]!, mul(s, w)[1]];
    return s;
  };
  for (let it = 0; it < 2000; it++) {
    let moved = 0;
    z = z.map((zi, i) => {
      let den: [number, number] = [1, 0];
      z.forEach((zj, j) => {
        if (j !== i) den = mul(den, [zi[0] - zj[0], zi[1] - zj[1]]);
      });
      const p = evalP(zi);
      const d2 = den[0] ** 2 + den[1] ** 2 || 1e-300;
      const q: [number, number] = [
        (p[0] * den[0] + p[1] * den[1]) / d2,
        (p[1] * den[0] - p[0] * den[1]) / d2,
      ];
      moved = Math.max(moved, Math.hypot(q[0], q[1]) / Math.max(Math.hypot(zi[0], zi[1]), 1e-300));
      return [zi[0] - q[0], zi[1] - q[1]];
    });
    if (moved < 1e-15) break;
  }
  return z;
}

const derivative = (c: readonly number[]) => c.slice(1).map((k, j) => k * (j + 1));
const horner = (c: readonly number[], t: number) => c.reduceRight((s, k) => s * t + k, 0);
/** Size of the terms of p at t, for a relative residual test. */
const termScale = (c: readonly number[], t: number) =>
  c.reduce((s, k, j) => s + Math.abs(k) * Math.abs(t) ** j, 0);

const snapInt = (r: number) =>
  Math.round(r) !== 0 && Math.abs(r - Math.round(r)) <= 1e-12 * Math.abs(r) ? Math.round(r) : r;

/**
 * Real roots of a polynomial, each listed once, and whether the list is
 * certainly complete (every root accounted for as real or clearly complex).
 */
export function polyRealRootsChecked(c: number[]): { roots: number[]; complete: boolean } {
  let deg = c.length - 1;
  while (deg > 0 && c[deg] === 0) deg--;
  // Exact zero roots first (x^4 + x^2 = x^2 (x^2 + 1)): the iteration handles them badly.
  let zeros = 0;
  while (zeros < deg && c[zeros] === 0) zeros++;
  if (zeros > 0) {
    const rest = polyRealRootsChecked(c.slice(zeros, deg + 1));
    const roots = rest.roots.includes(0) ? rest.roots : [...rest.roots, 0];
    return { roots: roots.sort((u, w) => u - w), complete: rest.complete };
  }
  const co = c.slice(0, deg + 1);
  if (deg === 0) return { roots: [], complete: true };
  if (deg === 1) return { roots: [-co[0]! / co[1]!], complete: true };
  if (deg === 2) {
    const [cc, b, a] = co as [number, number, number];
    const disc = b * b - 4 * a * cc;
    const tol = 1e-12 * Math.max(b * b, Math.abs(4 * a * cc));
    if (disc < -tol) return { roots: [], complete: true };
    if (Math.abs(disc) <= tol) return { roots: [-b / (2 * a)], complete: true };
    const s = Math.sqrt(disc);
    const q = -0.5 * (b + Math.sign(b || 1) * s);
    return { roots: [q / a, cc / q].sort((u, w) => u - w), complete: true };
  }
  const z = allRoots(co);
  let complete = true;
  const cands: number[] = [];
  for (const [re, im] of z) {
    const mod = Math.hypot(re, im);
    if (Math.abs(im) <= 1e-4 * mod) cands.push(re);
    else if (Math.abs(im) <= 1e-2 * mod) complete = false; // neither clearly real nor clearly complex
  }
  // Cluster nearby candidates: a cluster of m is a root of multiplicity m, polished
  // by Newton on the (m−1)th derivative, where it is a simple root.
  cands.sort((u, w) => u - w);
  const clusters: number[][] = [];
  for (const r of cands) {
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(r - last[last.length - 1]!) <= 1e-3 * Math.max(Math.abs(r), 1e-300))
      last.push(r);
    else clusters.push([r]);
  }
  const roots: number[] = [];
  for (const cl of clusters) {
    // A true m-fold root scatters the iteration by about eps^(1/m) (≈ 6e-6 for
    // m = 3). A wider cluster may be distinct close roots, (x−1)²(x−1.0001):
    // merging them would report one root where there are two.
    const spread = (cl[cl.length - 1]! - cl[0]!) / Math.max(Math.abs(cl[0]!), 1e-300);
    if (cl.length > 1 && spread > 3e-5) {
      complete = false;
      continue;
    }
    let d: readonly number[] = co;
    for (let k = 1; k < cl.length; k++) d = derivative(d);
    const dd = derivative(d);
    let r = cl.reduce((s, t) => s + t, 0) / cl.length;
    for (let k = 0; k < 60; k++) {
      const dv = horner(dd, r);
      if (dv === 0) break;
      const step = horner(d, r) / dv;
      r -= step;
      if (Math.abs(step) <= 1e-16 * Math.abs(r)) break;
    }
    if (Math.abs(horner(co, r)) <= 1e-8 * termScale(co, r)) roots.push(snapInt(r));
    else complete = false;
  }
  return { roots: roots.sort((u, w) => u - w), complete };
}

export function polyRealRoots(c: number[]): number[] {
  return polyRealRootsChecked(c).roots;
}

// ------------------------------------------------------------ general roots

/** Real roots of f in [lo, hi] by scanning for sign changes and refining by bisection. */
export function scanRoots(
  f: (t: number) => number,
  lo: number,
  hi: number,
  steps = 4000,
): number[] {
  const out: number[] = [];
  const h = (hi - lo) / steps;
  let x0 = lo;
  let y0 = f(x0);
  const push = (r: number) => {
    if (!out.some((s) => Math.abs(s - r) < 1e-7 * Math.max(1, Math.abs(r)))) out.push(r);
  };
  for (let i = 1; i <= steps; i++) {
    const x1 = lo + i * h;
    const y1 = f(x1);
    if (y0 === 0) push(x0);
    else if (Number.isFinite(y0) && Number.isFinite(y1) && y0 * y1 < 0) {
      let a = x0;
      let b = x1;
      let fa = y0;
      for (let k = 0; k < 200 && b - a > 1e-15 * Math.max(1, Math.abs(a)); k++) {
        const m = (a + b) / 2;
        const fm = f(m);
        if (!Number.isFinite(fm)) break;
        if (fa * fm <= 0) b = m;
        else {
          a = m;
          fa = fm;
        }
      }
      const r = (a + b) / 2;
      // A sign change across a pole is not a root.
      if (Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(y0), Math.abs(y1))) push(r);
    }
    x0 = x1;
    y0 = y1;
  }
  return out.sort((u, w) => u - w);
}

// ------------------------------------------------------------ quadrature

/** Definite integral by adaptive Simpson; undefined if the integrand is not finite on [a, b]. */
export function quadrature(
  f: (t: number) => number,
  a: number,
  b: number,
  tol = 1e-11,
): number | undefined {
  if (a === b) return 0;
  if (a > b) {
    const r = quadrature(f, b, a, tol);
    return r === undefined ? undefined : -r;
  }
  let bad = false;
  const F = (t: number) => {
    const y = f(t);
    if (!Number.isFinite(y)) bad = true;
    return y;
  };
  const simpson = (l: number, r: number, fl: number, fm: number, fr: number) =>
    ((r - l) / 6) * (fl + 4 * fm + fr);
  const rec = (
    l: number,
    r: number,
    fl: number,
    fm: number,
    fr: number,
    whole: number,
    eps: number,
    depth: number,
  ): number => {
    const m = (l + r) / 2;
    const lm = (l + m) / 2;
    const rm = (m + r) / 2;
    const flm = F(lm);
    const frm = F(rm);
    const left = simpson(l, m, fl, flm, fm);
    const right = simpson(m, r, fm, frm, fr);
    if (bad) return NaN;
    if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps)
      return left + right + (left + right - whole) / 15;
    return (
      rec(l, m, fl, flm, fm, left, eps / 2, depth - 1) +
      rec(m, r, fm, frm, fr, right, eps / 2, depth - 1)
    );
  };
  const fa = F(a);
  const fb = F(b);
  const fm = F((a + b) / 2);
  const res = rec(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), tol, 40);
  if (bad || !Number.isFinite(res)) return undefined;
  // Independent cross-checks, because adaptive Simpson can be fooled by its own
  // sample points (sin(100x)^2 sampled only at zeros) or step over a pole:
  //  - a sign change of 1/f in [a, b] is a pole;
  //  - Gauss–Legendre on 200 and 400 panels (nodes never aligned with Simpson's)
  //    must converge, and Simpson must agree with it within Gauss's own error.
  if (scanRoots((t) => 1 / f(t), a, b, 2000).length) return undefined;
  const g1 = gauss(f, a, b, 200);
  const g2 = gauss(f, a, b, 400);
  const mag = gauss((t) => Math.abs(f(t)), a, b, 400);
  if (g1 === undefined || g2 === undefined || mag === undefined) return undefined;
  const scale = Math.max(mag, 1e-300);
  // Gauss converges slowly at endpoint singularities such as sqrt(4 − x²) at 2,
  // so its own refinement difference sets the agreement tolerance.
  const gaussErr = Math.abs(g1 - g2);
  if (gaussErr > 1e-4 * scale) return undefined;
  if (Math.abs(res - g2) > Math.max(1e-8 * scale, 10 * gaussErr)) return undefined;
  return res;
}

const GL5: readonly (readonly [number, number])[] = [
  [0, 128 / 225],
  [Math.sqrt(5 - 2 * Math.sqrt(10 / 7)) / 3, (322 + 13 * Math.sqrt(70)) / 900],
  [-Math.sqrt(5 - 2 * Math.sqrt(10 / 7)) / 3, (322 + 13 * Math.sqrt(70)) / 900],
  [Math.sqrt(5 + 2 * Math.sqrt(10 / 7)) / 3, (322 - 13 * Math.sqrt(70)) / 900],
  [-Math.sqrt(5 + 2 * Math.sqrt(10 / 7)) / 3, (322 - 13 * Math.sqrt(70)) / 900],
];

/** Composite 5-point Gauss–Legendre; undefined if any node value is not finite. */
function gauss(f: (t: number) => number, a: number, b: number, panels: number): number | undefined {
  const h = (b - a) / panels;
  let sum = 0;
  for (let i = 0; i < panels; i++) {
    const mid = a + (i + 0.5) * h;
    for (const [x, w] of GL5) {
      const y = f(mid + (x * h) / 2);
      if (!Number.isFinite(y)) return undefined;
      sum += (w * y * h) / 2;
    }
  }
  return sum;
}

// ------------------------------------------------------------ limits

/** Neville extrapolation of y(h) to h = 0. */
function extrapolate(hs: number[], ys: number[]): number {
  const p = [...ys];
  const n = p.length;
  for (let k = 1; k < n; k++)
    for (let i = n - 1; i >= k; i--)
      p[i] = (hs[i - k]! * p[i]! - hs[i]! * p[i - 1]!) / (hs[i - k]! - hs[i]!);
  return p[n - 1]!;
}

/**
 * One-sided limit of g(t) as t → 0+, by evaluating at t = h0·2^-k and
 * extrapolating. Returns undefined when two extrapolation orders disagree
 * (no limit, or not smooth enough to tell).
 */
function limitAtZero(g: (t: number) => number): number | undefined {
  const a = limitAlong(g, 0.05, 2);
  // A second sequence with an irrational ratio: dyadic points alone can alias
  // (sin(pi x) as x → ∞ is 0 at every x = 20·2^k).
  const b = limitAlong(g, 0.0437, Math.E);
  if (a === undefined || b === undefined) return undefined;
  if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a))) return undefined;
  return a;
}

function limitAlong(g: (t: number) => number, h0: number, ratio: number): number | undefined {
  const hs = Array.from({ length: 7 }, (_, k) => h0 * ratio ** -k);
  const ys = hs.map(g);
  if (ys.some((y) => !Number.isFinite(y))) return undefined;
  const a = extrapolate(hs.slice(1), ys.slice(1));
  const b = extrapolate(hs.slice(2), ys.slice(2));
  const c = extrapolate(hs.slice(0, 6), ys.slice(0, 6));
  const scale = Math.max(1, Math.abs(a));
  if (Math.abs(a - b) > 1e-6 * scale || Math.abs(a - c) > 1e-5 * scale) return undefined;
  return Math.abs(a - Math.round(a)) < 1e-9 ? Math.round(a) : a;
}

export function numericLimit(
  f: (t: number) => number,
  point: number | "inf" | "-inf",
  side: "both" | "left" | "right" = "both",
): number | undefined {
  if (point === "inf") return limitAtZero((t) => f(1 / t));
  if (point === "-inf") return limitAtZero((t) => f(-1 / t));
  const right = side === "left" ? undefined : limitAtZero((t) => f(point + t));
  const left = side === "right" ? undefined : limitAtZero((t) => f(point - t));
  if (side === "right") return right;
  if (side === "left") return left;
  if (left === undefined || right === undefined) return undefined;
  return Math.abs(left - right) <= 1e-6 * Math.max(1, Math.abs(left))
    ? (left + right) / 2
    : undefined;
}
