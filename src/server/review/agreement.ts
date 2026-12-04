/**
 * Inter-reviewer agreement. Every item has two reviewers, but different
 * items have different pairs, so agreement beyond chance is Fleiss' kappa
 * with two ratings per item (which, unlike Cohen's kappa, does not assume
 * the same two raters throughout). Raw agreement carries a Wilson 95 %
 * interval. These describe reviewer consistency; they are not accuracy.
 */
import { countedReviewers, incomplete, matchesKey, responsesFor } from "./core.ts";
import type { Assignment, Form, Registry, ReviewSet } from "./schema.ts";

export type Agreement = {
  measure: string;
  items: number;
  agreed: number;
  rawAgreement: number | null;
  rawCi95: [number, number] | null;
  /** Fleiss' kappa; null when undefined (no items, or every rating identical). */
  kappa: number | null;
};

/** Wilson score interval for k successes in n trials (95 %). */
export function wilson(k: number, n: number, z = 1.959964): [number, number] | null {
  if (n === 0) return null;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const a = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - a) / d), Math.min(1, (c + a) / d)];
}

/** Fleiss' kappa for items each rated exactly twice. */
export function fleissKappa(pairs: readonly (readonly [string, string])[]): number | null {
  const n = pairs.length;
  if (n === 0) return null;
  const totals = new Map<string, number>();
  let pBar = 0;
  for (const [a, b] of pairs) {
    totals.set(a, (totals.get(a) ?? 0) + 1);
    totals.set(b, (totals.get(b) ?? 0) + 1);
    pBar += a === b ? 1 : 0; // P_i = (sum n_ij^2 - 2) / (2·1) is 1 or 0 with two raters
  }
  pBar /= n;
  let pe = 0;
  for (const t of totals.values()) pe += (t / (2 * n)) ** 2;
  if (pe === 1) return null;
  return (pBar - pe) / (1 - pe);
}

function summarise(measure: string, pairs: (readonly [string, string])[]): Agreement {
  const agreed = pairs.filter(([a, b]) => a === b).length;
  return {
    measure,
    items: pairs.length,
    agreed,
    rawAgreement: pairs.length ? agreed / pairs.length : null,
    rawCi95: wilson(agreed, pairs.length),
    kappa: fleissKappa(pairs),
  };
}

/** Agreement between the two counted, complete reviews of each item, per measure. */
export function agreement(
  set: ReviewSet,
  registry: Registry,
  assignments: readonly Assignment[],
  forms: readonly Form[],
): Agreement[] {
  const counted = (item: ReviewSet["items"][number]) =>
    countedReviewers(item, registry, assignments).counted;
  const rated = set.items.flatMap((item) => {
    const done = responsesFor(item, forms, "reviewer", set).filter(
      ({ by, r }) => counted(item).includes(by) && incomplete(set, r).length === 0,
    );
    const two = done.slice(0, 2);
    return two.length === 2 ? [{ item, a: two[0]!.r, b: two[1]!.r }] : [];
  });
  const out: Agreement[] = [
    summarise(
      "decision",
      rated.map(({ a, b }) => [a.decision ?? "", b.decision ?? ""] as const),
    ),
  ];
  if (set.setKind === "solve" || set.setKind === "label")
    out.push(
      summarise(
        "blind answer matches key",
        rated.map(
          ({ item, a, b }) =>
            [String(matchesKey(set, item, a)), String(matchesKey(set, item, b))] as const,
        ),
      ),
    );
  for (const f of set.setKind === "label" ? set.labelFields : [])
    out.push(
      summarise(
        `label ${f}`,
        rated.map(({ a, b }) => [norm(a.labels[f]), norm(b.labels[f])] as const),
      ),
    );
  const checklistKeys = new Set(rated.flatMap(({ a }) => Object.keys(a.checklist)));
  for (const c of [...checklistKeys].sort())
    out.push(
      summarise(
        `checklist ${c}`,
        rated.map(({ a, b }) => [String(a.checklist[c]), String(b.checklist[c])] as const),
      ),
    );
  return out;
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
