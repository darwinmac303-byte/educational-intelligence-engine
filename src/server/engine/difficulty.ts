import type { QuestionType, ReferenceSolution } from "./types.ts";

/**
 * Difficulty on the 1–5 scale used by question_track_map.
 *
 * `estimateDifficulty` is a provisional, explainable heuristic for new
 * items (labelled `heuristic`). Once real responses exist, `calibrate`
 * fits a Rasch model so difficulty comes from data (docs/AI_ARCHITECTURE.md
 * §8.3); the heuristic is never presented as calibrated.
 */
export type DifficultyEstimate = {
  readonly level: 1 | 2 | 3 | 4 | 5;
  readonly reasons: readonly string[];
};

const ADVANCED_FUNCTIONS = /\b(?:sin|cos|tan|asin|acos|atan|ln|log|exp|sqrt|sinh|cosh)\(/;

export function estimateDifficulty(input: {
  type: QuestionType;
  stem: string;
  solution?: ReferenceSolution | null;
}): DifficultyEstimate {
  let points = 0;
  const reasons: string[] = [];
  const steps = input.solution?.steps.length ?? 0;
  if (steps >= 2) {
    points += Math.min(3, steps - 1);
    reasons.push(`${steps} solution steps`);
  }
  if (input.solution?.steps.some((s) => ADVANCED_FUNCTIONS.test(s.expr))) {
    points += 1;
    reasons.push("uses trigonometric, logarithmic or root functions");
  }
  if (input.type === "mcq_multi" || input.type === "integer" || input.type === "numerical") {
    points += 1;
    reasons.push(`${input.type} answer (no options to eliminate)`);
  }
  const words = input.stem.split(/\s+/).length;
  if (words > 80) {
    points += 1;
    reasons.push("long stem");
  }
  const level = Math.min(
    5,
    Math.max(1, 1 + Math.round(points * 0.8)),
  ) as DifficultyEstimate["level"];
  return { level, reasons };
}

export type Response = {
  readonly personId: string;
  readonly itemId: string;
  readonly correct: boolean;
};

export type RaschFit = {
  /** Item difficulty in logits; higher is harder. */
  readonly items: ReadonlyMap<string, { readonly b: number; readonly n: number }>;
  readonly persons: ReadonlyMap<string, number>;
};

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Joint maximum-likelihood Rasch fit by gradient ascent with a small
 * Gaussian prior (keeps all-correct / all-wrong items finite). Item
 * difficulties are centred on 0.
 */
export function calibrate(
  responses: readonly Response[],
  iterations = 200,
  lr = 0.05,
  prior = 0.1,
): RaschFit {
  const theta = new Map<string, number>();
  const b = new Map<string, number>();
  const n = new Map<string, number>();
  for (const r of responses) {
    theta.set(r.personId, 0);
    b.set(r.itemId, 0);
    n.set(r.itemId, (n.get(r.itemId) ?? 0) + 1);
  }
  for (let it = 0; it < iterations; it++) {
    const gTheta = new Map<string, number>();
    const gB = new Map<string, number>();
    for (const r of responses) {
      const p = sigmoid((theta.get(r.personId) ?? 0) - (b.get(r.itemId) ?? 0));
      const resid = (r.correct ? 1 : 0) - p;
      gTheta.set(r.personId, (gTheta.get(r.personId) ?? 0) + resid);
      gB.set(r.itemId, (gB.get(r.itemId) ?? 0) - resid);
    }
    for (const [k, v] of theta) theta.set(k, v + lr * ((gTheta.get(k) ?? 0) - prior * v));
    for (const [k, v] of b) b.set(k, v + lr * ((gB.get(k) ?? 0) - prior * v));
    const mean = [...b.values()].reduce((s, x) => s + x, 0) / Math.max(1, b.size);
    for (const [k, v] of b) b.set(k, v - mean);
  }
  return {
    items: new Map([...b].map(([k, v]) => [k, { b: v, n: n.get(k) ?? 0 }])),
    persons: theta,
  };
}

/** Maps a Rasch difficulty (logits) to the 1–5 scale: ≤−1.5 → 1 … ≥1.5 → 5. */
export function levelFromLogit(bLogit: number): 1 | 2 | 3 | 4 | 5 {
  if (bLogit <= -1.5) return 1;
  if (bLogit <= -0.5) return 2;
  if (bLogit < 0.5) return 3;
  if (bLogit < 1.5) return 4;
  return 5;
}

/** Expected probability that an average student answers an item of this level correctly. */
export function expectedCorrectForLevel(level: number): number {
  const logit = (level - 3) * 1; // level 3 ↔ 0 logits
  return sigmoid(-logit);
}
