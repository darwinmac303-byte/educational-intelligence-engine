/**
 * Scoring for EIE-01 parse sets (docs/phase1/EIE-01_ANNOTATION.md, Scoring).
 * Pure; used by scripts/evaluate-understanding.ts and the unit tests.
 */
import { z } from "zod";
import { parseUnit, sameDimension } from "../units.ts";
import { QUESTION_FORMATS } from "../qr/types.ts";
import { toSI, type Understanding } from "./understand.ts";

export const parseItemSchema = z
  .object({
    id: z.string().min(1),
    track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]),
    stem: z.string().min(1),
    options: z.record(z.string(), z.string()).optional(),
    format: z.enum(QUESTION_FORMATS),
    quantities: z.array(
      z
        .object({
          value: z.number(),
          unit: z.string().refine((u) => toSI(1, u) !== undefined, "unit does not parse"),
          symbol: z.string().optional(),
        })
        .strict(),
    ),
    target: z
      .object({
        kind: z.enum(["numeric", "expression", "choice", "proof", "fact"]),
        unit: z
          .string()
          .refine((u) => toSI(1, u) !== undefined, "unit does not parse")
          .optional(),
      })
      .strict(),
  })
  .strict();

export const parseSetSchema = z
  .object({
    set: z.string(),
    written_by: z.string(),
    written_on: z.string(),
    /** A blind set: the evaluation never prints item-level output for it. */
    blind: z.boolean().optional(),
    items: z.array(parseItemSchema).min(1),
  })
  .passthrough();

export type ParseItem = z.infer<typeof parseItemSchema>;

type GoldQuantity = ParseItem["quantities"][number];
type PredQuantity = { readonly value: number; readonly unit: string };

function si(q: PredQuantity): { si: number; dim: readonly number[] } | undefined {
  return toSI(q.value, q.unit);
}

/** Gold and predicted quantities match on SI value (relative 1e-6) and dimension. */
export function quantitiesMatch(gold: GoldQuantity, pred: PredQuantity): boolean {
  const a = si(gold);
  const b = si(pred);
  if (!a || !b) return false;
  if (!sameDimension(a.dim as never, b.dim as never)) return false;
  const scale = Math.max(Math.abs(a.si), Math.abs(b.si));
  return scale === 0 ? true : Math.abs(a.si - b.si) / scale <= 1e-6;
}

/** One-to-one greedy matching; returns the number of true positives. */
export function matchQuantities(
  gold: readonly GoldQuantity[],
  pred: readonly PredQuantity[],
): number {
  const used = new Set<number>();
  let tp = 0;
  for (const p of pred) {
    const j = gold.findIndex((g, i) => !used.has(i) && quantitiesMatch(g, p));
    if (j >= 0) {
      used.add(j);
      tp += 1;
    }
  }
  return tp;
}

/** Same unit by dimension and scale (so "m/s^2" equals "m s^-2"). */
export function sameUnit(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a === b) return true;
  try {
    const ua = parseUnit(a);
    const ub = parseUnit(b);
    return sameDimension(ua.dim, ub.dim) && Math.abs(ua.scale - ub.scale) <= 1e-9 * ua.scale;
  } catch {
    return a === b;
  }
}

export type ItemScore = {
  readonly id: string;
  readonly track: ParseItem["track"];
  readonly formatOk: boolean;
  readonly predictedFormat: string;
  readonly tp: number;
  readonly gold: number;
  readonly predicted: number;
  readonly targetKindOk: boolean;
  readonly targetUnitOk: boolean;
};

export function scoreItem(item: ParseItem, u: Understanding): ItemScore {
  return {
    id: item.id,
    track: item.track,
    formatOk: u.format.type === item.format,
    predictedFormat: u.format.type,
    tp: matchQuantities(item.quantities, u.quantities),
    gold: item.quantities.length,
    predicted: u.quantities.length,
    targetKindOk: u.target.kind === item.target.kind,
    targetUnitOk: sameUnit(item.target.unit, u.target.unit),
  };
}

/** Metrics are null when there are no items (n = 0), never a vacuous 100 %. */
export type Aggregate = {
  readonly n: number;
  readonly formatAccuracy: number | null;
  readonly quantityPrecision: number | null;
  readonly quantityRecall: number | null;
  readonly quantityF1: number | null;
  readonly targetKindAccuracy: number | null;
  readonly targetUnitAccuracy: number | null;
};

export function aggregate(scores: readonly ItemScore[]): Aggregate {
  const n = scores.length;
  if (n === 0)
    return {
      n,
      formatAccuracy: null,
      quantityPrecision: null,
      quantityRecall: null,
      quantityF1: null,
      targetKindAccuracy: null,
      targetUnitAccuracy: null,
    };
  const sum = (f: (s: ItemScore) => number) => scores.reduce((a, s) => a + f(s), 0);
  const tp = sum((s) => s.tp);
  const gold = sum((s) => s.gold);
  const pred = sum((s) => s.predicted);
  // With nothing to find and nothing found, precision and recall are perfect.
  const p = pred === 0 ? (gold === 0 ? 1 : 0) : tp / pred;
  const r = gold === 0 ? (pred === 0 ? 1 : 0) : tp / gold;
  return {
    n,
    formatAccuracy: sum((s) => (s.formatOk ? 1 : 0)) / n,
    quantityPrecision: p,
    quantityRecall: r,
    quantityF1: p + r === 0 ? 0 : (2 * p * r) / (p + r),
    targetKindAccuracy: sum((s) => (s.targetKindOk ? 1 : 0)) / n,
    targetUnitAccuracy: sum((s) => (s.targetUnitOk ? 1 : 0)) / n,
  };
}
