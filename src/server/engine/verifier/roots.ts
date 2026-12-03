/**
 * Real roots of a one-variable function by scanning and bisection, for
 * EIE-04's independent check of formula nodes that carry an `equation`.
 * It shares nothing with the CAS root finder EIE-03 uses (polynomial
 * Durand–Kerner); a scan on a log grid finds sign changes and bisection
 * refines them.
 */

export type RootScan = {
  readonly roots: readonly number[];
  /**
   * True when some interval could not be evaluated. A root that only touches
   * zero (no sign change) is not found at all; callers treat "no root" as
   * inconclusive, never as a pass.
   */
  readonly uncertain: boolean;
};

function bisect(f: (x: number) => number, a: number, b: number, fa: number): number {
  let lo = a;
  let hi = b;
  let flo = fa;
  // Relative tolerance only: SI values can be 1e-31 (an electron's mass).
  for (let i = 0; i < 2200 && hi - lo > 4e-16 * Math.max(Math.abs(lo), Math.abs(hi)); i++) {
    const m = (lo + hi) / 2;
    const fm = f(m);
    if (!Number.isFinite(fm)) break;
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = m;
      flo = fm;
    } else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * Roots of f in [lo, hi] (either end may be infinite): grid points 0 and
 * ±10^k, at 400 steps per decade for k in [-15, 15] and 20 per decade out to
 * ±300, clipped to the interval.
 */
export function scanRoots(f: (x: number) => number, lo: number, hi: number): RootScan {
  const pts = new Set<number>([0]);
  const add = (k: number, perDecade: number) => {
    const x = Math.pow(10, k / perDecade);
    pts.add(x);
    pts.add(-x);
  };
  for (let k = -15 * 400; k <= 15 * 400; k++) add(k, 400);
  for (let k = -300 * 20; k <= 300 * 20; k++) add(k, 20);
  if (Number.isFinite(lo)) pts.add(lo);
  if (Number.isFinite(hi)) pts.add(hi);
  const xs = [...pts].filter((x) => x >= lo && x <= hi).sort((a, b) => a - b);
  const safe = (x: number) => {
    try {
      return f(x);
    } catch {
      return NaN;
    }
  };
  const roots: number[] = [];
  let uncertain = false;
  let px = NaN;
  let pf = NaN;
  for (const x of xs) {
    const fx = safe(x);
    if (!Number.isFinite(fx)) {
      // Overflow far out on the grid hides nothing a question could need.
      const extreme = x !== 0 && (Math.abs(x) > 1e150 || Math.abs(x) < 1e-150);
      uncertain = uncertain || (Number.isFinite(pf) && !extreme);
      px = NaN;
      pf = NaN;
      continue;
    }
    if (fx === 0) roots.push(x);
    else if (Number.isFinite(pf) && pf !== 0 && Math.sign(fx) !== Math.sign(pf))
      roots.push(bisect(safe, px, x, pf));
    px = x;
    pf = fx;
  }
  // Merge duplicates (an exact zero at a grid point next to a sign change).
  const merged: number[] = [];
  for (const r of roots.sort((a, b) => a - b))
    if (!merged.length || Math.abs(r - merged[merged.length - 1]!) > 1e-9 * Math.abs(r))
      merged.push(r);
  return { roots: merged, uncertain };
}
