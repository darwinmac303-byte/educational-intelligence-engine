import { evaluate } from "../engine/expr/evaluate.ts";
import { parseQuantity, parseUnit, sameDimension } from "../engine/units.ts";

/**
 * Turns what a student typed or picked into the canonical form the database
 * grades: option labels, or a number expressed in the answer's unit. The key
 * is never needed here, so normalising happens before the answer is sent.
 */
export type Normalized = { readonly selected: readonly string[] } | { readonly value: number };

export type NormalizeResult =
  { ok: true; normalized: Normalized | null } | { ok: false; message: string };

const CHOICE_TYPES = new Set(["mcq_single", "mcq_multi", "assertion_reason"]);

export function normalizeAnswer(
  type: string,
  answer: { selected?: readonly string[]; text?: string },
  answerUnit: string | null,
): NormalizeResult {
  if (CHOICE_TYPES.has(type)) {
    const selected = [
      ...new Set((answer.selected ?? []).map((s) => s.trim().toUpperCase())),
    ].filter((s) => /^[A-H]$/.test(s));
    if (selected.length === 0) return { ok: true, normalized: null };
    if (type !== "mcq_multi" && selected.length > 1)
      return { ok: false, message: "Choose one option." };
    return { ok: true, normalized: { selected: selected.sort() } };
  }
  const text = (answer.text ?? "").trim().replace(/,/g, "");
  if (text === "") return { ok: true, normalized: null };
  if (text.length > 100) return { ok: false, message: "That answer is too long." };

  const hasUnit = /[A-Za-zΩμµ°]/.test(
    text.replace(/[eE][+-]?\d+/g, "").replace(/×\s*10|x\s*10/g, ""),
  );
  try {
    if (hasUnit && answerUnit) {
      const q = parseQuantity(text);
      const target = parseUnit(answerUnit);
      if (!sameDimension(q.unit.dim, target.dim)) {
        return { ok: false, message: `That unit cannot be converted to ${answerUnit}.` };
      }
      return { ok: true, normalized: { value: q.si / target.scale } };
    }
    if (hasUnit) return { ok: false, message: "Enter a number only." };
    const value = evaluate(text);
    return { ok: true, normalized: { value } };
  } catch {
    return {
      ok: false,
      message: answerUnit
        ? `Enter a number, optionally with a unit such as ${answerUnit}.`
        : "Enter a number.",
    };
  }
}
