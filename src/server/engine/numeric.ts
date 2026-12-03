/**
 * Numeric answer comparison. Tolerances are explicit: an absolute and a
 * relative bound, the answer passing if it is within either. Integer-type
 * answers (JEE Main Section B) compare after rounding to the nearest
 * integer, as the official instructions say.
 */
export type Tolerance = { readonly abs?: number; readonly rel?: number };

export const DEFAULT_TOLERANCE: Tolerance = { rel: 1e-2 };

export function withinTolerance(
  candidate: number,
  expected: number,
  tol: Tolerance = DEFAULT_TOLERANCE,
): boolean {
  if (!Number.isFinite(candidate) || !Number.isFinite(expected)) return false;
  const diff = Math.abs(candidate - expected);
  if (tol.abs !== undefined && diff <= tol.abs) return true;
  if (tol.rel !== undefined && diff <= Math.abs(expected) * tol.rel) return true;
  // With no bounds given, only exact equality passes.
  return tol.abs === undefined && tol.rel === undefined ? diff === 0 : false;
}

export function significantFigures(written: string): number | null {
  const m = /^[+-]?(\d*)\.?(\d*)(?:[eE][+-]?\d+)?$/.exec(written.trim());
  if (!m) return null;
  const digits = `${m[1] ?? ""}${m[2] ?? ""}`.replace(/^0+/, "");
  if (digits === "") return 1;
  // Trailing zeros of an integer without a decimal point are ambiguous; count them.
  return digits.length;
}

/** "Rounded off to the nearest integer" (JEE Main 2027 bulletin wording). */
export function roundHalfAwayFromZero(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}
