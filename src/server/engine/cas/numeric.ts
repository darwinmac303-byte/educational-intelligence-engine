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

/** Coefficients c[0..n] of a polynomial of degree ≤ n, from exact sample points. */
export function polyCoefficients(f: Node, x: string, n: number): number[] | undefined {
  const g = at(f, x);
  const xs = Array.from({ length: n + 1 }, (_, i) => i - Math.floor(n / 2));
  const ys = xs.map(g);
  if (ys.some((y) => !Number.isFinite(y))) return undefined;
  // Solve the Vandermonde system by Gaussian elimination with partial pivoting.
  const A = xs.map((xi, i) => [...Array.from({ length: n + 1 }, (_, j) => xi ** j), ys[i]!]);
  for (let c = 0; c <= n; c++) {
    let piv = c;
    for (let r = c + 1; r <= n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r <= n; r++) {
      if (r === c) continue;
      const k = A[r]![c]! / A[c]![c]!;
      for (let j = c; j <= n + 1; j++) A[r]![j]! -= k * A[c]![j]!;
    }
  }
  const coef = A.map((row, i) => row[n + 1]! / row[i]!);
  // Check at points not used for the fit.
  for (const t of [0.37, -1.71, 2.9]) {
    const want = g(t);
    const got = coef.reduce((s, c, j) => s + c * t ** j, 0);
    if (!(Math.abs(want - got) <= 1e-7 * Math.max(1, Math.abs(want)))) return undefined;
  }
  return coef.map((c) => (Math.abs(c - Math.round(c)) < 1e-9 ? Math.round(c) : c));
}

/** All complex roots of a polynomial (Durand–Kerner); coefficients low → high. */
function allRoots(c: number[]): [number, number][] {
  const n = c.length - 1;
  const lead = c[n]!;
  const a = c.map((x) => x / lead);
  let z: [number, number][] = Array.from({ length: n }, (_, k) => {
    const r = 0.4 + 0.9 * k;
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
  for (let it = 0; it < 500; it++) {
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
      moved = Math.max(moved, Math.hypot(q[0], q[1]));
      return [zi[0] - q[0], zi[1] - q[1]];
    });
    if (moved < 1e-14) break;
  }
  return z;
}

export function polyRealRoots(c: number[]): number[] {
  let deg = c.length - 1;
  while (deg > 0 && c[deg] === 0) deg--;
  const co = c.slice(0, deg + 1);
  if (deg === 0) return [];
  if (deg === 1) return [-co[0]! / co[1]!];
  if (deg === 2) {
    const [cc, b, a] = co as [number, number, number];
    const disc = b * b - 4 * a * cc;
    if (disc < -1e-12 * Math.max(1, b * b)) return [];
    if (Math.abs(disc) <= 1e-12 * Math.max(1, b * b)) return [-b / (2 * a)];
    const s = Math.sqrt(disc);
    // Numerically stable form.
    const q = -0.5 * (b + Math.sign(b || 1) * s);
    return [q / a, cc / q].sort((u, w) => u - w);
  }
  const p = (t: number) => co.reduce((s, k, j) => s + k * t ** j, 0);
  const dp = (t: number) => co.reduce((s, k, j) => (j ? s + j * k * t ** (j - 1) : s), 0);
  const scale = Math.max(1, ...co.map(Math.abs));
  const roots: number[] = [];
  for (const [re, im] of allRoots(co)) {
    if (Math.abs(im) > 1e-6 * Math.max(1, Math.abs(re))) continue;
    let r = re;
    for (let k = 0; k < 50; k++) {
      const dv = dp(r);
      if (dv === 0) break;
      const step = p(r) / dv;
      r -= step;
      if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(r))) break;
    }
    if (Math.abs(p(r)) > 1e-8 * scale) continue;
    if (!roots.some((s) => Math.abs(s - r) < 1e-7 * Math.max(1, Math.abs(r)))) roots.push(r);
  }
  return roots
    .map((r) => (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r))
    .sort((u, w) => u - w);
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
  return bad || !Number.isFinite(res) ? undefined : res;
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
  const hs = Array.from({ length: 7 }, (_, k) => 0.05 * 2 ** -k);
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
