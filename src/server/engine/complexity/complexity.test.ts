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
  ranks,
  rankingSetSchema,
  resolvePairs,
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

  /** n items, every pair judged by two reviewers who agree that a later item is harder. */
  const perfectSet = (n: number) => {
    const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, stem: `item ${i}` }));
    const judgements: Judgement[] = [];
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        for (const judge of ["reviewer:one", "reviewer:two"])
          judgements.push(jd(`i${a}`, `i${b}`, "b", judge));
    return rankingSetSchema.parse({ set: "synthetic", track: "CBSE", items, judgements });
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

  it("refuses duplicate judgements by one judge and unknown items", () => {
    const base = {
      set: "s",
      track: "CBSE",
      items: [
        { id: "a", stem: "a" },
        { id: "b", stem: "b" },
      ],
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
  });

  it("refuses judgements from anyone but appointed people", () => {
    const base = {
      set: "s",
      track: "CBSE",
      items: [
        { id: "a", stem: "a" },
        { id: "b", stem: "b" },
      ],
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
