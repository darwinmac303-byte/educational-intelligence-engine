import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { loadKnowledge } from "../../knowledge/load";
import { parse } from "../expr/parser";
import { qrId, validateQR, withPart } from "../qr/invariants";
import type { QuestionRepresentation, SolutionGraph } from "../qr/types";
import { solveQuestion } from "../solver/solver";
import { understand } from "../understand/understand";
import { COMPLEXITY_VERSION, complexityProfile, nesting } from "./profile";
import {
  bradleyTerry,
  evaluateRanking,
  isSeededPlan,
  normaliseStem,
  planPairs,
  ranks,
  rankingSetSchema,
  resolvePairs,
  seededRandom,
  spearman,
  type Judgement,
} from "./ranking";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb = { version: loaded.version, ...loaded.base };

function solved(stem: string) {
  const u = understand(stem);
  const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
  if (out.status !== "solved") throw new Error(`not solved: ${stem}`);
  return { graph: out.graph, quantities: u.quantities, target: u.target };
}

describe("EIE-06 complexity profile", () => {
  it("counts nesting by operators and functions", () => {
    expect(nesting(parse("x"))).toBe(0);
    expect(nesting(parse("a*b"))).toBe(1);
    expect(nesting(parse("u*t + a*t^2/2"))).toBe(4);
    expect(nesting(parse("sqrt(2*G*M/R)"))).toBe(4);
  });

  it("profiles a substituted formula and a rearranged one", () => {
    const direct = complexityProfile(
      solved(
        "A car starts from rest and accelerates at 2 m/s^2 for 5 s. Find the distance covered.",
      ),
      kb,
    );
    const rearranged = complexityProfile(
      solved("A car accelerates from 10 m/s to 20 m/s in 5 s. Find the acceleration."),
      kb,
    );
    expect(direct.ok && rearranged.ok).toBe(true);
    if (!direct.ok || !rearranged.ok) return;
    expect(direct.complexity).toMatchObject({ steps: 1, formulaCount: 1, unitConversions: 0 });
    expect(rearranged.reasons).toContain("a formula must be rearranged");
  });

  it("counts a unit the student must convert", () => {
    const p = complexityProfile(
      solved("A car accelerates from 36 km/h to 72 km/h in 5 s. Find the acceleration."),
      kb,
    );
    expect(p.ok && p.complexity.unitConversions).toBe(2);
  });

  it("counts mL for a volume the formula takes in L, and not degrees", () => {
    const p = complexityProfile(
      solved("0.5 mol of NaCl is dissolved in 500 mL of solution. Find the molarity."),
      kb,
    );
    expect(p.ok && p.complexity.unitConversions).toBe(1);
    const angle = complexityProfile(
      solved(
        "A ball is projected at 20 m/s at 30° above the horizontal. Find the range. Take g = 10 m/s^2.",
      ),
      kb,
    );
    expect(angle.ok && angle.complexity.unitConversions).toBe(0);
  });

  it("does not count a distractor of another dimension as a conversion", () => {
    const s = solved(
      "A car starts from rest and accelerates at 2 m/s^2 for 5 s. Find the distance covered.",
    );
    const distractor = { value: 5000, unit: "g", si: 5 } as (typeof s.quantities)[number];
    const p = complexityProfile({ ...s, quantities: [...s.quantities, distractor] }, kb);
    expect(p.ok && p.complexity.unitConversions).toBe(0);
  });

  it("grows with more steps, and refuses formulas outside the Knowledge Layer", () => {
    const { graph } = solved(
      "A car starts from rest and accelerates at 2 m/s^2 for 5 s. Find the distance covered.",
    );
    const f = graph.nodes.find((n) => n.kind === "formula")!;
    const longer: SolutionGraph = {
      ...graph,
      nodes: [...graph.nodes, { ...f, id: "sci_extra", inputs: [f.id], expr: `2*${f.id}` }],
    };
    const a = complexityProfile({ graph }, kb);
    const b = complexityProfile({ graph: longer }, kb);
    expect(a.ok && b.ok && b.complexity.score > a.complexity.score).toBe(true);
    const unknown: SolutionGraph = {
      ...graph,
      nodes: graph.nodes.map((n) => (n.kind === "formula" ? { ...n, ref: "no_such_formula" } : n)),
    };
    expect(complexityProfile({ graph: unknown }, kb).ok).toBe(false);
  });

  it("passes the QR invariants, written after EIE-03", () => {
    const stem = "A car accelerates from 10 m/s to 20 m/s in 5 s. Find the acceleration.";
    const s = solved(stem);
    const p = complexityProfile(s, kb);
    if (!p.ok) throw new Error(p.reason);
    const base: QuestionRepresentation = {
      qrVersion: 1,
      id: qrId(stem),
      text: { stem },
      track: "CBSE",
      quantities: s.quantities,
      target: s.target,
      concepts: [],
      provenance: {
        source: "eie-test",
        tier: "internal",
        permittedUses: ["store", "display"],
        aiGenerated: false,
      },
      trace: [],
    };
    const used = { outcome: "ok" as const, used: [] };
    let qr = withPart(base, "EIE-03", { solution: s.graph }, { version: "t", ...used });
    qr = withPart(
      qr,
      "EIE-06",
      { complexity: p.complexity },
      { version: COMPLEXITY_VERSION, ...used },
    );
    expect(validateQR(qr)).toEqual([]);
  });
});

// The judgements below are synthetic test fixtures for the statistics only. They are not an
// expert order and measure nothing about EIE-06.
describe("EIE-06 ranking statistics", () => {
  it("ranks with ties and computes Spearman", () => {
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    expect(Number.isNaN(spearman([1, 1, 1], [1, 2, 3]))).toBe(true);
  });

  it("recovers a known order with Bradley–Terry", () => {
    const ids = ["a", "b", "c", "d"];
    const out: { winner: string; loser: string; w: number }[] = [];
    // Each later item beats each earlier one 3 times out of 4.
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < i; j++)
        out.push(
          { winner: ids[i]!, loser: ids[j]!, w: 3 },
          { winner: ids[j]!, loser: ids[i]!, w: 1 },
        );
    const bt = bradleyTerry(ids, out);
    const s = ids.map((id) => bt.get(id)!);
    expect(s[0]! < s[1]! && s[1]! < s[2]! && s[2]! < s[3]!).toBe(true);
    // An item that always wins stays finite.
    const one = bradleyTerry(["x", "y"], [{ winner: "x", loser: "y", w: 5 }]);
    expect(Number.isFinite(one.get("x"))).toBe(true);
  });

  const jd = (
    a: string,
    b: string,
    harder: Judgement["harder"],
    judge: string,
    adjudication = false,
  ): Judgement => ({ a, b, harder, judge, adjudication });

  it("uses an adjudicator only where two distinct judges disagree", () => {
    const r = resolvePairs([
      jd("p", "q", "a", "reviewer:one"),
      jd("p", "q", "a", "reviewer:two"),
      jd("q", "p", "b", "reviewer:three", true), // ignored: the first judges agree
      jd("p", "r", "a", "reviewer:one"),
      jd("p", "r", "b", "reviewer:two"), // disagree, no adjudication: unresolved
      jd("q", "r", "a", "reviewer:one"),
      jd("q", "r", "b", "reviewer:two"),
      jd("q", "r", "b", "reviewer:three", true), // decides
      jd("r", "s", "a", "reviewer:one"),
      jd("r", "s", "b", "reviewer:two"),
      jd("r", "s", "b", "reviewer:one", true), // a first judge cannot adjudicate
      jd("s", "t", "a", "reviewer:three", true), // an adjudication alone counts for nothing
      jd("t", "u", "a", "reviewer:one"), // one judge: not enough
    ]);
    expect(r).toMatchObject({
      pairs: 6,
      judgedPairs: 4,
      agreed: 1,
      adjudicated: 1,
      unresolved: 2,
      invalid: 2,
    });
    expect(r.outcomes).toEqual([
      { winner: "p", loser: "q", w: 1 },
      { winner: "r", loser: "q", w: 1 },
    ]);
  });

  const plannedFrom = (js: readonly Judgement[]) => [
    ...new Map(
      js.map((j) => [[j.a, j.b].sort().join(","), [j.a, j.b] as [string, string]]),
    ).values(),
  ];

  /** n items, every pair judged by two reviewers who agree that a later item is harder. */
  const perfectSet = (n: number) => {
    const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, stem: `item ${i}` }));
    const judgements: Judgement[] = [];
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        for (const judge of ["reviewer:one", "reviewer:two"])
          judgements.push(jd(`i${a}`, `i${b}`, "b", judge));
    return rankingSetSchema.parse({
      set: "synthetic",
      track: "CBSE",
      items,
      pairSeed: 1,
      pairs: plannedFrom(judgements),
      judgements,
    });
  };

  it("meets the gate only on a full-size set whose lower bound clears 0.6", () => {
    const set = perfectSet(40);
    const aligned = new Map(set.items.map((it, k) => [it.id, k]));
    const reversed = new Map(set.items.map((it, k) => [it.id, -k]));
    const good = evaluateRanking(set, aligned, { bootstrap: 100 });
    expect(good.spearman).toBeCloseTo(1);
    expect(good.notMet).toEqual([]);
    expect(good.meetsGate).toBe(true);
    expect(evaluateRanking(set, reversed, { bootstrap: 100 }).meetsGate).toBe(false);
  });

  it("never meets the gate on a small set or a poorly profiled one", () => {
    const small = perfectSet(5);
    const r = evaluateRanking(small, new Map(small.items.map((it, k) => [it.id, k])), {
      bootstrap: 100,
    });
    expect(r.spearman).toBeCloseTo(1);
    expect(r.meetsGate).toBe(false);
    const big = perfectSet(44);
    // Only 3 of 44 items profiled: the expert order is still fitted on all 44.
    const few = new Map(big.items.slice(0, 3).map((it, k) => [it.id, k]));
    const e = evaluateRanking(big, few, { bootstrap: 50 });
    expect(e.itemsCompared).toBe(44);
    expect(e.itemsProfiled).toBe(3);
    expect(e.meetsGate).toBe(false);
  });

  /**
   * A noisy synthetic set at the design minimum: n items, 3n random pairs, two judges who
   * each follow a Bradley–Terry model of the true order (sometimes disagreeing), and a
   * third person who adjudicates every disagreement.
   */
  const noisySet = (n: number, seed: number, agree = true) => {
    const rnd = seededRandom(seed);
    const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, stem: `item ${i}` }));
    const judgements: Judgement[] = [];
    const seen = new Set<string>();
    while (seen.size < 3 * n) {
      const a = Math.floor(rnd() * n);
      const b = Math.floor(rnd() * n);
      const key = `${Math.min(a, b)},${Math.max(a, b)}`;
      if (a === b || seen.has(key)) continue;
      seen.add(key);
      const pB = 1 / (1 + Math.exp(-(b - a) / (n / 8)));
      const say = () => (agree ? (rnd() < pB ? "b" : "a") : rnd() < 0.5 ? "b" : "a");
      const one = say();
      const two = say();
      judgements.push(jd(`i${a}`, `i${b}`, one, "reviewer:one"));
      judgements.push(jd(`i${a}`, `i${b}`, two, "reviewer:two"));
      if (one !== two) judgements.push(jd(`i${a}`, `i${b}`, say(), "reviewer:three", true));
    }
    return rankingSetSchema.parse({
      set: "synthetic",
      track: "CBSE",
      items,
      pairSeed: seed,
      pairs: plannedFrom(judgements),
      judgements,
    });
  };

  it("passes an honest minimum-size set and keeps the point estimate inside its interval", () => {
    const set = noisySet(40, 7);
    const scores = new Map(set.items.map((it, k) => [it.id, k]));
    const e = evaluateRanking(set, scores, { bootstrap: 300 });
    expect(e.spearman).toBeGreaterThanOrEqual(e.ci95[0]);
    expect(e.spearman).toBeLessThanOrEqual(e.ci95[1]);
    expect(e.bootstrap.usable).toBeGreaterThanOrEqual(0.9 * 300);
    expect(e.notMet).toEqual([]);
    expect(e.meetsGate).toBe(true);
    // The judgement interval is conservative: it sits at or below the point estimate.
    expect(e.judgementCi95[0]).toBeLessThanOrEqual(e.spearman);
  });

  it("counts planned pairs that were left out entirely against the cap", () => {
    const set = noisySet(40, 9);
    const dropped = new Set(set.pairs.slice(0, 12).map((p) => [...p].sort().join(",")));
    const omitted = {
      ...set,
      judgements: set.judgements.filter((j) => !dropped.has([j.a, j.b].sort().join(","))),
    };
    const scores = new Map(set.items.map((it, i) => [it.id, i]));
    const e = evaluateRanking(omitted, scores, { bootstrap: 50 });
    expect(e.notMet.some((x) => x.includes("unjudged"))).toBe(true);
  });

  it("counts pairs left without a second judge against the cap", () => {
    const set = noisySet(40, 5);
    // Drop reviewer two's judgement on a tenth of the pairs.
    let k = 0;
    const thinned = {
      ...set,
      judgements: set.judgements.filter((j) => !(j.judge === "reviewer:two" && k++ % 10 === 0)),
    };
    const scores = new Map(set.items.map((it, i) => [it.id, i]));
    const e = evaluateRanking(thinned, scores, { bootstrap: 50 });
    expect(e.resolution.invalid).toBeGreaterThan(0);
    expect(e.notMet.some((x) => x.includes("without two judges"))).toBe(true);
  });

  it("refuses a set whose judges rarely agree", () => {
    const set = noisySet(40, 11, false);
    const scores = new Map(set.items.map((it, k) => [it.id, k]));
    const e = evaluateRanking(set, scores, { bootstrap: 50 });
    expect(e.meetsGate).toBe(false);
    expect(e.notMet.some((x) => x.includes("agree on"))).toBe(true);
  });

  it("refuses duplicate judgements by one judge and unknown items", () => {
    const base = {
      set: "s",
      track: "CBSE",
      items: [
        { id: "a", stem: "a" },
        { id: "b", stem: "b" },
      ],
      pairSeed: 1,
      pairs: [["a", "b"]],
    };
    expect(
      rankingSetSchema.safeParse({
        ...base,
        judgements: [jd("a", "b", "a", "reviewer:one"), jd("b", "a", "b", "reviewer:one")],
      }).success,
    ).toBe(false);
    expect(
      rankingSetSchema.safeParse({ ...base, judgements: [jd("a", "zz", "a", "reviewer:one")] })
        .success,
    ).toBe(false);
    expect(
      rankingSetSchema.safeParse({
        ...base,
        items: [
          { id: "a", stem: "Same  question" },
          { id: "b", stem: "same question" },
        ],
        judgements: [],
      }).success,
    ).toBe(false);
    // The base itself parses; a judgement on a pair that was not planned does not.
    expect(rankingSetSchema.safeParse({ ...base, judgements: [] }).success).toBe(true);
    expect(
      rankingSetSchema.safeParse({
        ...base,
        items: [...base.items, { id: "c", stem: "c" }],
        judgements: [jd("a", "c", "a", "reviewer:one")],
      }).success,
    ).toBe(false);
  });

  it("refuses judgements from anyone but appointed people", () => {
    const base = {
      set: "s",
      track: "CBSE",
      items: [
        { id: "a", stem: "a" },
        { id: "b", stem: "b" },
      ],
      pairSeed: 1,
      pairs: [["a", "b"]],
    };
    for (const judge of ["agent:claude", "claude", "reviewer:", "owner"])
      expect(
        rankingSetSchema.safeParse({
          ...base,
          judgements: [{ a: "a", b: "b", harder: "a", judge }],
        }).success,
      ).toBe(false);
    expect(rankingSetSchema.safeParse({ ...base, track: "ALL", judgements: [] }).success).toBe(
      false,
    );
  });
});

describe("EIE-06 evaluation script", () => {
  const run = (args: string[]) => {
    try {
      execFileSync("node", ["scripts/evaluate-complexity.ts", ...args], {
        encoding: "utf8",
        stdio: "pipe",
      });
      return { code: 0, err: "" };
    } catch (e) {
      const x = e as { status: number; stderr: string };
      return { code: x.status, err: String(x.stderr) };
    }
  };

  it("reads ranking sets only from the rankings directory, and only committed", () => {
    const outside = run(["--rankings", "eval/engine/rankings/../solver-dev-v1.yaml"]);
    expect(outside.code).toBe(1);
    expect(outside.err).toContain("read only from eval/engine/rankings/");
    // A path in the directory that was never committed (no file is written).
    const r = run(["--rankings", "eval/engine/rankings/zz-never-committed.yaml"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/not committed/);
  });
});

describe("EIE-06 pair plan", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({
    id: `c${String(i).padStart(2, "0")}`,
    stem: `Item ${i}: find the speed after ${i + 1} s.`,
  }));
  it("is deterministic, ignores item order, and gives about 8 pairs per item", () => {
    const p = planPairs(items, 20261204);
    expect(planPairs([...items].reverse(), 20261204)).toEqual(p);
    expect(planPairs(items, 20261205)).not.toEqual(p);
    const keys = new Set(p.map(([a, b]) => `${a},${b}`));
    expect(keys.size).toBe(p.length);
    expect(p.length).toBeGreaterThan(180);
    expect(p.length).toBeLessThanOrEqual(200);
    const deg = new Map<string, number>();
    for (const [a, b] of p) {
      expect(a < b).toBe(true);
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
    }
    for (const it of items) expect(deg.get(it.id)!).toBeGreaterThanOrEqual(4);
  });

  it("cannot be steered by relabelling ids: the same stems meet whatever their ids", () => {
    const byStem = (its: typeof items) => {
      const stem = new Map(its.map((x) => [x.id, normaliseStem(x.stem)]));
      return planPairs(its, 7)
        .map(([a, b]) => [stem.get(a)!, stem.get(b)!].sort().join(" | "))
        .sort();
    };
    // Reverse the id labels and change only case and spacing of the stems.
    const relabelled = items.map((x, i) => ({
      id: items[items.length - 1 - i]!.id,
      stem: `  ${x.stem.toUpperCase().replace(/ /g, "  ")} `,
    }));
    expect(byStem(relabelled)).toEqual(byStem(items));
  });

  it("accepts only the seeded plan, in any order or orientation", () => {
    const pairs = planPairs(items, 7);
    expect(isSeededPlan({ items, pairSeed: 7, pairs })).toBe(true);
    const flipped = pairs.map(([a, b]) => [b, a] as [string, string]).reverse();
    expect(isSeededPlan({ items, pairSeed: 7, pairs: flipped })).toBe(true);
    // A hand-picked plan (one pair swapped for another) is refused, and so is a dropped pair.
    const swapped = [...pairs.slice(1), ["c00", "c49"] as [string, string]];
    expect(isSeededPlan({ items, pairSeed: 7, pairs: swapped })).toBe(false);
    expect(isSeededPlan({ items, pairSeed: 7, pairs: pairs.slice(1) })).toBe(false);
    expect(isSeededPlan({ items, pairSeed: 8, pairs })).toBe(false);
  });
});
