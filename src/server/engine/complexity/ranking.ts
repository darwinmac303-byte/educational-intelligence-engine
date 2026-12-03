/**
 * EIE-06 expert-ranking evaluation (P1-M6). Turns human pairwise judgements
 * ("which of these two takes more work for a student of this track?") into
 * an expert order with a Bradley–Terry fit, and compares it with the
 * complexity profile by Spearman's rank correlation and a bootstrap
 * confidence interval. Design: docs/phase1/EIE-06_RANKING_DESIGN.md.
 *
 * Judgements come only from reviewers the owner appointed
 * (knowledge/reviewers.yaml). The schema accepts only "reviewer:<id>"
 * judges (not "owner", not agents); the evaluation script also requires
 * each id to be appointed; the PR guardrail refuses agent commits that add
 * judgements (scripts/guardrails/knowledge-reviews.mjs).
 */
import { z } from "zod";

export const RANKING_VERSION = "eie-06-rank/2";

/** Design minimums (EIE-06_RANKING_DESIGN.md): below them the gate is never met. */
export const MIN_ITEMS = 40;
export const MIN_PAIRS_PER_ITEM = 3;
export const MIN_PROFILED_FRACTION = 0.9;
export const GATE = 0.6;

const judgeId = z
  .string()
  .regex(/^reviewer:[a-z0-9_-]{2,40}$/, "judges are reviewers the owner appointed");

export const judgementSchema = z
  .object({
    /** The pair, as item ids of the ranking set. */
    a: z.string().min(1),
    b: z.string().min(1),
    /** Which item takes more work: a, b, or a tie. */
    harder: z.enum(["a", "b", "tie"]),
    judge: judgeId,
    /** Set by the adjudicator, only on a pair the two first judges disagreed on. */
    adjudication: z.boolean().default(false),
  })
  .strict()
  .refine((j) => j.a !== j.b, "a pair compares two different items");

const pairKey = (a: string, b: string) => [a, b].sort().join("\u0000");

export const rankingSetSchema = z
  .object({
    set: z.string().min(1),
    /** One track per set: tracks are never ranked together. */
    track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADVANCED", "NEET"]),
    items: z.array(z.object({ id: z.string().min(1), stem: z.string().min(1) }).strict()).min(2),
    judgements: z.array(judgementSchema),
  })
  .strict()
  .superRefine((s, ctx) => {
    const ids = new Set(s.items.map((i) => i.id));
    if (ids.size !== s.items.length) ctx.addIssue({ code: "custom", message: "duplicate item id" });
    const seen = new Set<string>();
    s.judgements.forEach((j, k) => {
      if (!ids.has(j.a) || !ids.has(j.b))
        ctx.addIssue({ code: "custom", path: ["judgements", k], message: "unknown item id" });
      // One judgement per judge per pair: a judge cannot count twice.
      const key = `${pairKey(j.a, j.b)}\u0000${j.judge}`;
      if (seen.has(key))
        ctx.addIssue({
          code: "custom",
          path: ["judgements", k],
          message: `${j.judge} judges this pair twice`,
        });
      seen.add(key);
    });
  });
export type RankingSet = z.infer<typeof rankingSetSchema>;
export type Judgement = z.infer<typeof judgementSchema>;

export type Outcome = { readonly winner: string; readonly loser: string; readonly w: number };

/**
 * Bradley–Terry strengths by the minorisation–maximisation algorithm
 * (Hunter 2004), with half a win and half a loss against a virtual
 * reference of strength 1 so an item that won or lost everything stays
 * finite. A tie counts as half a win each way. Returned as log-strengths
 * centred on 0; higher is "more work". Items with no comparisons get NaN.
 */
export function bradleyTerry(
  ids: readonly string[],
  outcomes: readonly Outcome[],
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
  const prior = 0.5;
  let p = new Array<number>(n).fill(1);
  const compared = new Array<boolean>(n).fill(false);
  const edges = [...pairs].map(([key, c]) => {
    const [i, j] = key.split(",").map(Number) as [number, number];
    compared[i] = compared[j] = true;
    return [i, j, c] as const;
  });
  for (let it = 0; it < iterations; it++) {
    const denom = new Array<number>(n).fill(0);
    for (const [i, j, c] of edges) {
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
  // Round away floating-point noise, so identical win records tie in rank.
  return new Map(ids.map((id, i) => [id, Math.round((logs[i]! - centre) * 1e9) / 1e9]));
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

export type PairResolution = {
  readonly outcomes: Outcome[];
  /** Pairs with at least one judgement. */
  readonly pairs: number;
  /** Pairs judged by at least two distinct first judges. */
  readonly judgedPairs: number;
  readonly agreed: number;
  readonly adjudicated: number;
  /** Judged pairs the first judges disagreed on with no valid adjudication. */
  readonly unresolved: number;
  /** Pairs not usable: fewer than two distinct first judges. */
  readonly invalid: number;
};

/**
 * The final judgement per pair. A pair counts only when at least two
 * distinct first judges judged it. If they agree, that stands (any
 * adjudication is ignored). If they disagree, exactly one adjudication by a
 * person who is not one of the first judges decides; otherwise the pair is
 * unresolved.
 */
export function resolvePairs(judgements: readonly Judgement[]): PairResolution {
  const byPair = new Map<string, Judgement[]>();
  for (const j of judgements) {
    const key = pairKey(j.a, j.b);
    byPair.set(key, [...(byPair.get(key) ?? []), j]);
  }
  const outcomes: Outcome[] = [];
  let judgedPairs = 0;
  let agreed = 0;
  let adjudicated = 0;
  let unresolved = 0;
  let invalid = 0;
  const harderOf = (j: Judgement) => (j.harder === "tie" ? "tie" : j.harder === "a" ? j.a : j.b);
  for (const js of byPair.values()) {
    const firsts = new Map<string, string>();
    for (const j of js.filter((x) => !x.adjudication)) firsts.set(j.judge, harderOf(j));
    const adjs = js.filter((x) => x.adjudication);
    if (firsts.size < 2) {
      invalid++;
      continue;
    }
    judgedPairs++;
    const verdicts = [...firsts.values()];
    let verdict: string;
    if (verdicts.every((v) => v === verdicts[0])) {
      agreed++;
      verdict = verdicts[0]!;
    } else if (adjs.length === 1 && !firsts.has(adjs[0]!.judge)) {
      adjudicated++;
      verdict = harderOf(adjs[0]!);
    } else {
      unresolved++;
      continue;
    }
    const [x, y] = [js[0]!.a, js[0]!.b];
    if (verdict === "tie")
      outcomes.push({ winner: x, loser: y, w: 0.5 }, { winner: y, loser: x, w: 0.5 });
    else outcomes.push({ winner: verdict, loser: verdict === x ? y : x, w: 1 });
  }
  return { outcomes, pairs: byPair.size, judgedPairs, agreed, adjudicated, unresolved, invalid };
}

export type RankingEvaluation = {
  readonly itemsInSet: number;
  readonly itemsProfiled: number;
  readonly itemsCompared: number;
  readonly resolution: Omit<PairResolution, "outcomes">;
  readonly firstJudgeAgreement: number | null;
  readonly spearman: number;
  readonly ci95: readonly [number, number];
  readonly bootstrap: { readonly requested: number; readonly usable: number };
  readonly gate: number;
  readonly meetsGate: boolean;
  /** Why the gate is not met, when it is not. */
  readonly notMet: readonly string[];
};

/** Linear-interpolated quantile of sorted values (type 7). */
function quantile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo]! + (h - lo) * (sorted[hi]! - sorted[lo]!);
}

/**
 * Spearman between the expert Bradley–Terry order and the profile scores,
 * with a percentile bootstrap that resamples items and refits Bradley–Terry
 * on the comparisons among the resampled items each time, so the interval
 * covers judgement noise as well as item sampling.
 *
 * The gate counts as met only when all hold: the lower 95 % bound is
 * ≥ 0.6; at least MIN_ITEMS items are compared and profiled; there are
 * MIN_PAIRS_PER_ITEM resolved pairs per compared item; at least
 * MIN_PROFILED_FRACTION of the set's items are profiled; and at least 90 %
 * of bootstrap resamples are usable. The expert order is fitted on all of
 * the set's items, before any are dropped for lacking a profile.
 */
export function evaluateRanking(
  set: RankingSet,
  scores: ReadonlyMap<string, number>,
  opts: { readonly bootstrap?: number; readonly seed?: number } = {},
): RankingEvaluation {
  const all = set.items.map((i) => i.id);
  const r = resolvePairs(set.judgements);
  const bt = bradleyTerry(all, r.outcomes);
  const compared = all.filter((id) => Number.isFinite(bt.get(id)));
  const usable = compared.filter((id) => scores.has(id));
  const rho = spearman(
    usable.map((id) => bt.get(id)!),
    usable.map((id) => scores.get(id)!),
  );

  const rnd = seededRandom(opts.seed ?? 20261203);
  const B = opts.bootstrap ?? 1000;
  const reps: number[] = [];
  for (let b = 0; b < B && usable.length >= 3; b++) {
    const sample = usable.map(() => usable[Math.floor(rnd() * usable.length)]!);
    const mult = new Map<string, number>();
    for (const id of sample) mult.set(id, (mult.get(id) ?? 0) + 1);
    // Comparisons among the resampled items, weighted by how often each was drawn.
    const outs = r.outcomes
      .filter((o) => mult.has(o.winner) && mult.has(o.loser))
      .map((o) => ({ ...o, w: o.w * mult.get(o.winner)! * mult.get(o.loser)! }));
    const fit = bradleyTerry([...mult.keys()], outs);
    const xs = sample.map((id) => fit.get(id)!);
    const v = xs.every(Number.isFinite)
      ? spearman(
          xs,
          sample.map((id) => scores.get(id)!),
        )
      : NaN;
    if (Number.isFinite(v)) reps.push(v);
  }
  reps.sort((a, b) => a - b);
  const ci: [number, number] = [quantile(reps, 0.025), quantile(reps, 0.975)];

  const resolved = r.agreed + r.adjudicated;
  const profiled = all.filter((id) => scores.has(id)).length;
  const notMet: string[] = [];
  if (usable.length < MIN_ITEMS)
    notMet.push(`${usable.length} compared and profiled items; the design needs ${MIN_ITEMS}`);
  if (resolved < MIN_PAIRS_PER_ITEM * Math.max(1, compared.length))
    notMet.push(`${resolved} resolved pairs; the design needs ${MIN_PAIRS_PER_ITEM} per item`);
  if (profiled < MIN_PROFILED_FRACTION * all.length)
    notMet.push(
      `${profiled} of ${all.length} items profiled; the design needs ${MIN_PROFILED_FRACTION * 100} %`,
    );
  if (reps.length < 0.9 * B) notMet.push(`only ${reps.length} of ${B} bootstrap resamples usable`);
  if (!(ci[0] >= GATE)) notMet.push(`lower 95 % bound ${ci[0]} is below ${GATE}`);

  const { outcomes: _outcomes, ...resolution } = r;
  return {
    itemsInSet: all.length,
    itemsProfiled: profiled,
    itemsCompared: compared.length,
    resolution,
    firstJudgeAgreement: r.judgedPairs ? r.agreed / r.judgedPairs : null,
    spearman: rho,
    ci95: ci,
    bootstrap: { requested: B, usable: reps.length },
    gate: GATE,
    meetsGate: notMet.length === 0,
    notMet,
  };
}
