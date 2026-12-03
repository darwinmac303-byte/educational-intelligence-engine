/**
 * EIE-06 expert-ranking evaluation (P1-M6). Turns human pairwise judgements
 * ("which of these two takes more work for a student of this track?") into
 * an expert order with a Bradley–Terry fit, and compares it with the
 * complexity profile by Spearman's rank correlation and a bootstrap
 * confidence interval. Design: docs/phase1/EIE-06_RANKING_DESIGN.md.
 *
 * Judgements come only from reviewers the owner appointed
 * (knowledge/reviewers.yaml). Agent judgements are never accepted as the
 * expert order: the schema refuses any judge that is not "reviewer:<id>"
 * or "owner", and the evaluation script refuses ids that are not appointed.
 */
import { z } from "zod";

export const RANKING_VERSION = "eie-06-rank/1";

const judgeId = z
  .string()
  .regex(/^reviewer:[a-z0-9_-]{2,40}$|^owner$/, "judges are appointed people");

export const judgementSchema = z
  .object({
    /** The pair, as item ids of the ranking set. */
    a: z.string().min(1),
    b: z.string().min(1),
    /** Which item takes more work: a, b, or a tie. */
    harder: z.enum(["a", "b", "tie"]),
    judge: judgeId,
    /** Set by the adjudicator when the two first judges disagreed. */
    adjudication: z.boolean().default(false),
  })
  .strict()
  .refine((j) => j.a !== j.b, "a pair compares two different items");

export const rankingSetSchema = z
  .object({
    set: z.string().min(1),
    /** One track per set: tracks are never ranked together. */
    track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADVANCED", "NEET"]),
    items: z.array(z.object({ id: z.string().min(1), stem: z.string().min(1) }).strict()).min(2),
    judgements: z.array(judgementSchema),
  })
  .strict();
export type RankingSet = z.infer<typeof rankingSetSchema>;
export type Judgement = z.infer<typeof judgementSchema>;

/**
 * Bradley–Terry strengths by the minorisation–maximisation algorithm
 * (Hunter 2004). A tie counts as half a win each way. Strengths are
 * returned as log-strengths centred on 0; a higher value is "more work".
 * Items with no comparisons get NaN.
 */
export function bradleyTerry(
  ids: readonly string[],
  outcomes: readonly { readonly winner: string; readonly loser: string; readonly w: number }[],
  iterations = 500,
): Map<string, number> {
  const idx = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const wins = new Array<number>(n).fill(0);
  const pairs = new Map<string, number>(); // "i,j" (i<j) → number of comparisons
  for (const o of outcomes) {
    const i = idx.get(o.winner);
    const j = idx.get(o.loser);
    if (i === undefined || j === undefined) continue;
    wins[i]! += o.w;
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    pairs.set(key, (pairs.get(key) ?? 0) + o.w);
  }
  // A small prior (half a win and half a loss against a virtual reference of strength 1)
  // keeps an item that won or lost everything finite.
  const prior = 0.5;
  let p = new Array<number>(n).fill(1);
  const compared = new Array<boolean>(n).fill(false);
  for (const key of pairs.keys()) {
    const [i, j] = key.split(",").map(Number) as [number, number];
    compared[i] = compared[j] = true;
  }
  for (let it = 0; it < iterations; it++) {
    const denom = new Array<number>(n).fill(0);
    for (const [key, c] of pairs) {
      const [i, j] = key.split(",").map(Number) as [number, number];
      const s = c / (p[i]! + p[j]!);
      denom[i]! += s;
      denom[j]! += s;
    }
    const next = p.map((pi, i) =>
      compared[i] ? (wins[i]! + prior) / (denom[i]! + (2 * prior) / (pi + 1)) : pi,
    );
    // The virtual reference (strength 1) fixes the scale, so no renormalising is needed.
    const delta = next.reduce((m, x, i) => Math.max(m, Math.abs(Math.log(x / p[i]!))), 0);
    p = next;
    if (delta < 1e-10) break;
  }
  const logs = p.map((x, i) => (compared[i] ? Math.log(x) : NaN));
  const usable = logs.filter(Number.isFinite);
  const centre = usable.reduce((s, x) => s + x, 0) / Math.max(1, usable.length);
  return new Map(ids.map((id, i) => [id, logs[i]! - centre]));
}

/** Average ranks (1-based), ties sharing the mean rank. */
export function ranks(xs: readonly number[]): number[] {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let k = 0; k < order.length;) {
    let e = k;
    while (e + 1 < order.length && order[e + 1]![0] === order[k]![0]) e++;
    for (let t = k; t <= e; t++) r[order[t]![1]] = (k + e) / 2 + 1;
    k = e + 1;
  }
  return r;
}

/** Spearman's rank correlation (Pearson on average ranks); NaN when undefined. */
export function spearman(x: readonly number[], y: readonly number[]): number {
  if (x.length !== y.length || x.length < 3) return NaN;
  const rx = ranks(x);
  const ry = ranks(y);
  const m = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = m(rx);
  const my = m(ry);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < rx.length; i++) {
    sxy += (rx[i]! - mx) * (ry[i]! - my);
    sxx += (rx[i]! - mx) ** 2;
    syy += (ry[i]! - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** A small deterministic generator, so a reported interval can be reproduced. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2 ** 32;
  };
}

/** The final judgement per pair: the adjudicator's when there is one, else the agreeing pair. */
export function resolvePairs(judgements: readonly Judgement[]): {
  outcomes: { winner: string; loser: string; w: number }[];
  pairs: number;
  agreed: number;
  disagreedUnresolved: number;
} {
  const byPair = new Map<string, Judgement[]>();
  for (const j of judgements) {
    const key = [j.a, j.b].sort().join("\u0000");
    byPair.set(key, [...(byPair.get(key) ?? []), j]);
  }
  const outcomes: { winner: string; loser: string; w: number }[] = [];
  let agreed = 0;
  let disagreedUnresolved = 0;
  const harderOf = (j: Judgement) => (j.harder === "tie" ? "tie" : j.harder === "a" ? j.a : j.b);
  for (const js of byPair.values()) {
    const adj = js.find((j) => j.adjudication);
    const first = js.filter((j) => !j.adjudication).map(harderOf);
    let verdict: string | undefined;
    if (adj) verdict = harderOf(adj);
    else if (first.length >= 2 && first.every((v) => v === first[0])) verdict = first[0];
    if (first.length >= 2 && first.every((v) => v === first[0])) agreed++;
    if (verdict === undefined) {
      disagreedUnresolved++;
      continue;
    }
    const [x, y] = [js[0]!.a, js[0]!.b];
    if (verdict === "tie") {
      outcomes.push({ winner: x, loser: y, w: 0.5 }, { winner: y, loser: x, w: 0.5 });
    } else outcomes.push({ winner: verdict, loser: verdict === x ? y : x, w: 1 });
  }
  return { outcomes, pairs: byPair.size, agreed, disagreedUnresolved };
}

export type RankingEvaluation = {
  readonly items: number;
  readonly pairs: number;
  readonly firstJudgeAgreement: number | null;
  readonly unresolvedPairs: number;
  readonly spearman: number;
  readonly ci95: readonly [number, number];
  readonly gate: 0.6;
  readonly meetsGate: boolean;
};

/**
 * Spearman between the expert Bradley–Terry order and the profile scores,
 * with a percentile bootstrap over items (pairs among resampled items are
 * kept). The gate counts as met only when the lower 95 % bound is ≥ 0.6,
 * so a small set cannot pass on luck.
 */
export function evaluateRanking(
  set: RankingSet,
  scores: ReadonlyMap<string, number>,
  opts: { readonly bootstrap?: number; readonly seed?: number } = {},
): RankingEvaluation {
  const ids = set.items.map((i) => i.id).filter((id) => scores.has(id));
  const r = resolvePairs(set.judgements);
  const bt = bradleyTerry(ids, r.outcomes);
  const usable = ids.filter((id) => Number.isFinite(bt.get(id)));
  const rho = spearman(
    usable.map((id) => bt.get(id)!),
    usable.map((id) => scores.get(id)!),
  );
  const rnd = seededRandom(opts.seed ?? 20261203);
  const reps: number[] = [];
  const B = opts.bootstrap ?? 1000;
  for (let b = 0; b < B && usable.length >= 3; b++) {
    const sample = usable.map(() => usable[Math.floor(rnd() * usable.length)]!);
    const x = sample.map((id) => bt.get(id)!);
    const y = sample.map((id) => scores.get(id)!);
    const v = spearman(x, y);
    if (Number.isFinite(v)) reps.push(v);
  }
  reps.sort((a, b) => a - b);
  const q = (p: number) => reps[Math.min(reps.length - 1, Math.floor(p * reps.length))] ?? NaN;
  const ci: [number, number] = [q(0.025), q(0.975)];
  return {
    items: usable.length,
    pairs: r.pairs,
    firstJudgeAgreement: r.pairs ? r.agreed / r.pairs : null,
    unresolvedPairs: r.disagreedUnresolved,
    spearman: rho,
    ci95: ci,
    gate: 0.6,
    meetsGate: Number.isFinite(ci[0]) && ci[0] >= 0.6,
  };
}
