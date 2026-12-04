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
import { createHash } from "node:crypto";
import { z } from "zod";

export const RANKING_VERSION = "eie-06-rank/4";

/** Design minimums (EIE-06_RANKING_DESIGN.md): below them the gate is never met. */
export const MIN_ITEMS = 40;
export const MIN_PAIRS_PER_ITEM = 3;
export const MIN_PROFILED_FRACTION = 0.9;
export const MAX_UNRESOLVED_FRACTION = 0.05;
export const MIN_AGREEMENT = 0.7;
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
    /**
     * The planned pairs, drawn with a recorded seed and committed before any judgement.
     * Every planned pair counts: one left out or unjudged counts against the cap, and a
     * judgement on an unplanned pair is refused, so pairs cannot be chosen afterwards.
     */
    pairSeed: z.number().int(),
    pairs: z.array(z.tuple([z.string().min(1), z.string().min(1)])).min(1),
    judgements: z.array(judgementSchema),
  })
  .strict()
  .superRefine((s, ctx) => {
    const ids = new Set(s.items.map((i) => i.id));
    if (ids.size !== s.items.length) ctx.addIssue({ code: "custom", message: "duplicate item id" });
    // The same question under two ids would count twice toward the minimum size.
    const stems = new Set(s.items.map((i) => i.stem.toLowerCase().replace(/\s+/g, " ").trim()));
    if (stems.size !== s.items.length)
      ctx.addIssue({ code: "custom", message: "the same stem appears twice" });
    const planned = new Set<string>();
    s.pairs.forEach(([a, b], k) => {
      if (!ids.has(a) || !ids.has(b) || a === b)
        ctx.addIssue({
          code: "custom",
          path: ["pairs", k],
          message: "a planned pair names two items",
        });
      const key = pairKey(a, b);
      if (planned.has(key))
        ctx.addIssue({ code: "custom", path: ["pairs", k], message: "pair planned twice" });
      planned.add(key);
    });
    const seen = new Set<string>();
    s.judgements.forEach((j, k) => {
      if (!planned.has(pairKey(j.a, j.b)))
        ctx.addIssue({ code: "custom", path: ["judgements", k], message: "pair was not planned" });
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

/** Rounds of `planPairs`: each round puts every item in two pairs, so 4 rounds ≈ 8 per item. */
export const PLAN_ROUNDS = 4;

/** A stem as it is hashed for the plan: case, spacing and surrounding blanks do not count. */
export const normaliseStem = (stem: string) => stem.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The only accepted pair plan for a set, so nobody can pick pairs (for example by
 * profile-score gaps). The items are first ordered by sha256(pairSeed, normalised stem),
 * never by id, so relabelling ids cannot steer the plan; the ids are only carried along.
 * Each round then shuffles that order with the seed and pairs each item with the next
 * one in a cycle; a pair already planned is skipped. Pairs are returned as sorted
 * [a, b] (a < b by id), in plan order.
 *
 * The stems must be committed before the seed exists (the evaluation script checks
 * this), so stem wording cannot be tuned against a known seed either.
 */
export function planPairs(
  items: readonly { readonly id: string; readonly stem: string }[],
  pairSeed: number,
  rounds: number = PLAN_ROUNDS,
): [string, string][] {
  const keyed = items.map((it) => ({
    id: it.id,
    h: createHash("sha256")
      .update(`${pairSeed}\u0000${normaliseStem(it.stem)}`)
      .digest("hex"),
  }));
  keyed.sort((x, y) => (x.h < y.h ? -1 : x.h > y.h ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const base = [...new Set(keyed.map((k) => k.id))];
  const rnd = seededRandom(pairSeed);
  const seen = new Set<string>();
  const out: [string, string][] = [];
  if (base.length < 2) return out;
  for (let r = 0; r < rounds; r++) {
    const order = [...base];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (let i = 0; i < order.length; i++) {
      const x = order[i]!;
      const y = order[(i + 1) % order.length]!;
      const pair: [string, string] = x < y ? [x, y] : [y, x];
      const key = pair.join("\u0000");
      if (x === y || seen.has(key)) continue;
      seen.add(key);
      out.push(pair);
    }
  }
  return out;
}

/** True when the set's planned pairs are exactly `planPairs(items, pairSeed)`, as unordered pairs. */
export function isSeededPlan(set: {
  readonly items: readonly { readonly id: string; readonly stem: string }[];
  readonly pairSeed: number;
  readonly pairs: readonly (readonly [string, string])[];
}): boolean {
  const canon = (ps: readonly (readonly [string, string])[]) =>
    ps
      .map(([a, b]) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`))
      .sort()
      .join("\n");
  return canon(set.pairs) === canon(planPairs(set.items, set.pairSeed));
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
  /** Over items, with the full-data expert order. */
  readonly ci95: readonly [number, number];
  /** Over judgements (pairs resampled, order refitted); usually wider and lower. */
  readonly judgementCi95: readonly [number, number];
  readonly bootstrap: { readonly requested: number; readonly usable: number };
  readonly gate: number;
  readonly meetsGate: boolean;
  /** Why the gate is not met, when it is not. */
  readonly notMet: readonly string[];
};

/** Outcomes grouped by pair, so a bootstrap resamples whole pairs (a tie is two halves). */
function groupByPair(outcomes: readonly Outcome[]): Outcome[][] {
  const m = new Map<string, Outcome[]>();
  for (const o of outcomes) {
    const k = pairKey(o.winner, o.loser);
    m.set(k, [...(m.get(k) ?? []), o]);
  }
  return [...m.values()];
}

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
 * with two seeded percentile bootstraps: over items (with the full-data
 * order), and over judgements (pairs resampled, order refitted; this one
 * is conservative). The gate needs both lower bounds ≥ 0.6.
 *
 * The gate counts as met only when all hold: the lower 95 % bound is
 * ≥ 0.6; at least MIN_ITEMS items are compared and profiled; there are
 * MIN_PAIRS_PER_ITEM resolved pairs per compared item; at least
 * MIN_PROFILED_FRACTION of the set's items are profiled; at least 90 % of
 * bootstrap resamples are usable; at most MAX_UNRESOLVED_FRACTION of judged
 * pairs are unresolved; and the first judges agree on at least
 * MIN_AGREEMENT of judged pairs. The expert order is fitted on all of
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

  // Two intervals, both from a seeded percentile bootstrap.
  //  - Items: resample items with the full-data expert strengths (which items were drawn).
  //  - Judgements: resample the resolved pairs, refit Bradley–Terry on all items, and
  //    recompute ρ on the items that still have a pair (judgement noise). Refitting on
  //    fewer distinct pairs adds noise to the strengths, so this interval is usually wider
  //    and lower than the one over items, though not always.
  // The gate needs both lower bounds ≥ GATE.
  const rnd = seededRandom(opts.seed ?? 20261203);
  const B = opts.bootstrap ?? 1000;
  const itemReps: number[] = [];
  const judgementReps: number[] = [];
  const pairOutcomes = groupByPair(r.outcomes);
  for (let b = 0; b < B && usable.length >= 3; b++) {
    const sample = usable.map(() => usable[Math.floor(rnd() * usable.length)]!);
    const vi = spearman(
      sample.map((id) => bt.get(id)!),
      sample.map((id) => scores.get(id)!),
    );
    if (Number.isFinite(vi)) itemReps.push(vi);
    const outs = pairOutcomes.flatMap(() => pairOutcomes[Math.floor(rnd() * pairOutcomes.length)]!);
    const fit = bradleyTerry(all, outs);
    // Items left with no drawn pair drop out of this resample; losing over 10 % makes it unusable.
    const kept = usable.filter((id) => Number.isFinite(fit.get(id)));
    const vj =
      kept.length < 0.9 * usable.length
        ? NaN
        : spearman(
            kept.map((id) => fit.get(id)!),
            kept.map((id) => scores.get(id)!),
          );
    if (Number.isFinite(vj)) judgementReps.push(vj);
  }
  itemReps.sort((a, b) => a - b);
  judgementReps.sort((a, b) => a - b);
  const ci: [number, number] = [quantile(itemReps, 0.025), quantile(itemReps, 0.975)];
  const judgementCi: [number, number] = [
    quantile(judgementReps, 0.025),
    quantile(judgementReps, 0.975),
  ];
  const reps = itemReps.length <= judgementReps.length ? itemReps : judgementReps;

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
  // A set whose judges rarely agree, or whose disagreements were left open, measures an
  // unclear task, and open pairs could hide inconvenient verdicts.
  // Pairs missing a second judge count too: a judge skipping inconvenient pairs must not
  // help a set pass.
  // Planned pairs nobody judged count as well, so leaving out whole pairs cannot help.
  const planned = set.pairs.length;
  const open = r.unresolved + r.invalid + Math.max(0, planned - r.pairs);
  if (open > MAX_UNRESOLVED_FRACTION * planned)
    notMet.push(
      `${open} of ${planned} planned pairs unresolved, unjudged or without two judges; at most ${MAX_UNRESOLVED_FRACTION * 100} % allowed`,
    );
  if (r.judgedPairs && r.agreed / r.judgedPairs < MIN_AGREEMENT)
    notMet.push(
      `first judges agree on ${Math.round((100 * r.agreed) / r.judgedPairs)} % of pairs; the design needs ${MIN_AGREEMENT * 100} %`,
    );
  if (!(ci[0] >= GATE)) notMet.push(`lower 95 % bound over items ${ci[0]} is below ${GATE}`);
  if (!(judgementCi[0] >= GATE))
    notMet.push(`lower 95 % bound over judgements ${judgementCi[0]} is below ${GATE}`);

  return {
    itemsInSet: all.length,
    itemsProfiled: profiled,
    itemsCompared: compared.length,
    resolution: {
      pairs: r.pairs,
      judgedPairs: r.judgedPairs,
      agreed: r.agreed,
      adjudicated: r.adjudicated,
      unresolved: r.unresolved,
      invalid: r.invalid,
    },
    firstJudgeAgreement: r.judgedPairs ? r.agreed / r.judgedPairs : null,
    spearman: rho,
    ci95: ci,
    judgementCi95: judgementCi,
    bootstrap: { requested: B, usable: reps.length },
    gate: GATE,
    meetsGate: notMet.length === 0,
    notMet,
  };
}
