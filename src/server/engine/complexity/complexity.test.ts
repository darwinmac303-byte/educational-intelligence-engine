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

  it("uses the adjudicator only where the two judges disagree", () => {
    const j = (
      a: string,
      b: string,
      harder: Judgement["harder"],
      judge: string,
      adjudication = false,
    ) => ({ a, b, harder, judge, adjudication }) as Judgement;
    const r = resolvePairs([
      j("p", "q", "a", "reviewer:one"),
      j("p", "q", "a", "reviewer:two"),
      j("p", "r", "a", "reviewer:one"),
      j("p", "r", "b", "reviewer:two"),
      j("q", "r", "a", "reviewer:one"),
      j("q", "r", "b", "reviewer:two"),
      j("q", "r", "b", "reviewer:three", true),
    ]);
    expect(r.pairs).toBe(3);
    expect(r.agreed).toBe(1);
    expect(r.disagreedUnresolved).toBe(1); // p–r has no adjudication
    expect(r.outcomes).toContainEqual({ winner: "p", loser: "q", w: 1 });
    expect(r.outcomes).toContainEqual({ winner: "r", loser: "q", w: 1 });
  });

  it("meets the gate only when the lower bound clears 0.6", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, stem: `item ${i}` }));
    const judgements: Judgement[] = [];
    for (let a = 0; a < 12; a++)
      for (let b = a + 1; b < 12; b++)
        for (const judge of ["reviewer:one", "reviewer:two"])
          judgements.push({ a: `i${a}`, b: `i${b}`, harder: "b", judge, adjudication: false });
    const set = rankingSetSchema.parse({ set: "synthetic", track: "CBSE", items, judgements });
    const aligned = new Map(items.map((it, k) => [it.id, k]));
    const reversed = new Map(items.map((it, k) => [it.id, -k]));
    const good = evaluateRanking(set, aligned, { bootstrap: 200 });
    expect(good.spearman).toBeCloseTo(1);
    expect(good.meetsGate).toBe(true);
    expect(evaluateRanking(set, reversed, { bootstrap: 200 }).meetsGate).toBe(false);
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
    for (const judge of ["agent:claude", "claude", "reviewer:"])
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
