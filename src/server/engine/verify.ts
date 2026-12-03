import { ExprError, parse } from "./expr/parser.ts";
import { evaluate } from "./expr/evaluate.ts";
import { DEFAULT_TOLERANCE, roundHalfAwayFromZero, withinTolerance } from "./numeric.ts";
import { equivalent } from "./symbolic.ts";
import type { AnswerKey, CandidateAnswer, Verification } from "./types.ts";
import { hasUnitText, parseQuantity, parseUnit, sameDimension } from "./units.ts";

const norm = (s: string) => s.trim().toUpperCase();

function textOf(c: CandidateAnswer): string | null {
  return c.type === "text" ? c.text : null;
}

/**
 * Checks a candidate answer against a key by computation, never by
 * trusting the candidate's own claims (CLAUDE.md §5.6).
 */
export type VerifyOptions = {
  /**
   * When the key has a unit, a bare number is not evidence that the answerer
   * knew the unit, so it is "not_checkable" instead of being read in the
   * key's unit. Use it for model output; students see the unit beside the box.
   */
  readonly requireUnit?: boolean;
};

export function verifyAnswer(
  key: AnswerKey,
  candidate: CandidateAnswer,
  opts: VerifyOptions = {},
): Verification {
  switch (key.type) {
    case "mcq_single": {
      const picked = candidate.type === "choice" ? candidate.selected : [textOf(candidate) ?? ""];
      if (picked.length !== 1 || !picked[0])
        return {
          status: "unparseable",
          method: "choice_match",
          detail: "Select exactly one option.",
        };
      return {
        status: norm(picked[0]) === norm(key.correct) ? "correct" : "incorrect",
        method: "choice_match",
      };
    }
    case "mcq_multi": {
      const picked =
        candidate.type === "choice"
          ? candidate.selected
          : (textOf(candidate) ?? "").split(/[,\s]+/).filter(Boolean);
      if (picked.length === 0)
        return { status: "unparseable", method: "choice_match", detail: "No option selected." };
      const a = new Set(picked.map(norm));
      const b = new Set(key.correct.map(norm));
      const same = a.size === b.size && [...a].every((x) => b.has(x));
      return { status: same ? "correct" : "incorrect", method: "choice_match" };
    }
    case "integer": {
      const text = textOf(candidate);
      if (text === null) return { status: "unparseable", method: "integer_rounding" };
      let value: number;
      try {
        value = evaluate(text.replace(/,/g, ""));
      } catch {
        return { status: "unparseable", method: "integer_rounding", detail: "Enter a number." };
      }
      // The answerer must give an integer; a non-integer is wrong, not rounded.
      if (Math.abs(value - Math.round(value)) > 1e-9)
        return { status: "incorrect", method: "integer_rounding", detail: "Not an integer." };
      return {
        status: Math.round(value) === roundHalfAwayFromZero(key.value) ? "correct" : "incorrect",
        method: "integer_rounding",
      };
    }
    case "numerical": {
      const text = textOf(candidate);
      if (text === null) return { status: "unparseable", method: "numeric" };
      const tol = key.tolerance ?? DEFAULT_TOLERANCE;
      if (key.unit !== undefined) {
        try {
          const q = parseQuantity(text);
          const expected = parseUnit(key.unit);
          const hasUnit = hasUnitText(text);
          if (!hasUnit && opts.requireUnit) {
            return {
              status: "not_checkable",
              method: "numeric_with_units",
              detail: "No unit was given.",
            };
          }
          if (!hasUnit) {
            // A bare number is read in the key's unit.
            return {
              status: withinTolerance(q.value, key.value, tol) ? "correct" : "incorrect",
              method: "numeric",
            };
          }
          if (!sameDimension(q.unit.dim, expected.dim)) {
            return {
              status: "incorrect",
              method: "numeric_with_units",
              detail: "The unit has the wrong dimension.",
            };
          }
          return {
            status: withinTolerance(q.si, key.value * expected.scale, tol)
              ? "correct"
              : "incorrect",
            method: "numeric_with_units",
          };
        } catch (e) {
          return {
            status: "unparseable",
            method: "numeric_with_units",
            detail: e instanceof ExprError ? e.message : undefined,
          };
        }
      }
      try {
        const value = evaluate(text.replace(/,/g, ""));
        return {
          status: withinTolerance(value, key.value, tol) ? "correct" : "incorrect",
          method: "numeric",
        };
      } catch {
        return { status: "unparseable", method: "numeric", detail: "Enter a number." };
      }
    }
    case "expression": {
      const text = textOf(candidate);
      if (text === null) return { status: "unparseable", method: "symbolic" };
      try {
        parse(text);
      } catch (e) {
        return {
          status: "unparseable",
          method: "symbolic",
          detail: e instanceof ExprError ? e.message : undefined,
        };
      }
      const result = equivalent(text, key.expr, { domains: key.domains });
      if (result === "undetermined")
        return {
          status: "not_checkable",
          method: "symbolic",
          detail: "Could not evaluate the expressions.",
        };
      return { status: result === "equivalent" ? "correct" : "incorrect", method: "symbolic" };
    }
  }
}
