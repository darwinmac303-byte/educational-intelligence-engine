import { evaluate } from "./expr/evaluate.ts";
import { withinTolerance } from "./numeric.ts";
import { parseQuantity, sameDimension, type Quantity } from "./units.ts";

/**
 * Checks that a chosen MCQ option agrees with a computed value (for example
 * a model's final number). Every option must be machine-readable and exactly
 * one must match; otherwise the check says `not_checkable` rather than
 * guessing (verifier fixture semantics, eval/fixtures/verifier-cases.yaml).
 */
export type ConsistencyOutcome = "verified" | "mismatch" | "not_checkable";

function read(text: string): Quantity | null {
  const t = text.trim();
  try {
    return parseQuantity(t);
  } catch {
    try {
      const v = evaluate(t);
      return parseQuantity(String(v));
    } catch {
      return null;
    }
  }
}

export function checkOptionConsistency(
  options: readonly string[],
  selected: string,
  value: string | null,
  tolerance = { rel: 1e-3 },
): ConsistencyOutcome {
  if (value === null) return "not_checkable";
  const v = read(value);
  const parsed = options.map(read);
  if (!v || parsed.some((p) => p === null)) return "not_checkable";
  const matches = parsed
    .map((p, i) => ({ p: p!, i }))
    .filter(
      ({ p }) => sameDimension(p.unit.dim, v.unit.dim) && withinTolerance(p.si, v.si, tolerance),
    );
  if (matches.length !== 1) {
    // No option has this value with a compatible unit: a dimensional clash
    // cannot be judged, but a clean miss proves the choice wrong.
    if (matches.length === 0 && parsed.some((p) => sameDimension(p!.unit.dim, v.unit.dim)))
      return "mismatch";
    return "not_checkable";
  }
  const label = String.fromCharCode(65 + matches[0]!.i);
  return label === selected.trim().toUpperCase() ? "verified" : "mismatch";
}
