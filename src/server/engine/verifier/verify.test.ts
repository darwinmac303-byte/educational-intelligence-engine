import { describe, expect, it } from "vitest";
import { loadKnowledge } from "../../knowledge/load";
import { showableAsCorrect, validateQR, qrId, withPart } from "../qr/invariants";
import type { QuestionRepresentation, SolutionGraph } from "../qr/types";
import { solveQuestion } from "../solver/solver";
import { understand } from "../understand/understand";
import { evalVerifierExpr, parseVerifierExpr } from "./evaluate";
import { MUTATION_KINDS, mutants } from "./mutate";
import { REVIEW_CORRECT, REVIEW_PROBES } from "./review-probes";
import { scanRoots } from "./roots";
import { verifySolution, VERIFIER_VERSION } from "./verify";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb = {
  version: loaded.version,
  formulas: loaded.base.formulas,
  constants: loaded.base.constants,
};

function solved(stem: string) {
  const u = understand(stem);
  const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
  if (out.status !== "solved") throw new Error(`not solved: ${stem}`);
  return { stem, u, graph: out.graph };
}
const check = (s: ReturnType<typeof solved>, graph: SolutionGraph = s.graph) =>
  verifySolution({ graph, stem: s.stem, quantities: s.u.quantities, target: s.u.target }, kb);
const outcome = (v: ReturnType<typeof check>, m: string) =>
  v.checks.find((c) => c.method === m)?.outcome;
const edit = (g: SolutionGraph, id: string, f: (n: SolutionGraph["nodes"][number]) => void) => {
  const c = structuredClone(g);
  f(c.nodes.find((n) => n.id === id)!);
  return c;
};

describe("EIE-04 evaluator (independent of the solver's)", () => {
  it("follows the shared precedence rules", () => {
    const v = (s: string, scope: Record<string, number> = {}) =>
      evalVerifierExpr(s, new Map(Object.entries(scope)));
    expect(v("-2^2")).toBe(-4);
    expect(v("2^3^2")).toBe(512);
    expect(v("2*-3")).toBe(-6);
    expect(v("a*t^2/2", { a: 4, t: 5 })).toBe(50);
    expect(v("2 sin(x)", { x: Math.PI / 2 })).toBeCloseTo(2, 15);
    expect(v("log(100) + ln(e)")).toBeCloseTo(3, 15);
    expect(v("2**3")).toBe(8);
  });

  it("refuses unknown names, bad arity and non-finite results", () => {
    expect(() => evalVerifierExpr("x + 1", new Map())).toThrow();
    expect(() => evalVerifierExpr("sqrt(1, 2)", new Map())).toThrow();
    expect(() => evalVerifierExpr("1/0", new Map())).toThrow();
    expect(() => evalVerifierExpr("sqrt(-1)", new Map())).toThrow();
    expect(() => parseVerifierExpr("(1 + 2")).toThrow();
  });

  it("finds roots across SI scales and in a domain", () => {
    expect(scanRoots((m) => 1.6e-19 - (m * 36e10) / 2, 0, Infinity).roots[0]).toBeCloseTo(
      8.888888888888889e-31,
      40,
    );
    const both = scanRoots((x) => x * x - 4, -Infinity, Infinity).roots;
    expect(both).toHaveLength(2);
    expect(scanRoots((x) => x * x - 4, 0, Infinity).roots).toEqual([2]);
  });
});

describe("EIE-04 verifier", () => {
  it("verifies correct graphs, with two value checks of different methods", () => {
    for (const stem of [
      "A body starts from rest with a uniform acceleration of 4 m/s^2. How long does it take to cover 50 m?",
      "A ball is projected at 30 degrees with a speed of 20 m/s. Find its horizontal range.",
      "A truck moving at 72 km/h is brought to rest in 10 s by uniform braking. Find its acceleration.",
      "Calculate the molarity of a solution containing 0.1 mol of glucose in 250 mL of solution.",
      "An electron has a kinetic energy of 1.6e-19 J and moves at 6e5 m/s. Find its mass.",
    ]) {
      const v = check(solved(stem));
      expect(v.status, stem).toBe("verified");
      expect(v.version).toBe(VERIFIER_VERSION);
      expect(outcome(v, "recompute_independent")).toBe("pass");
      expect(outcome(v, "back_substitution")).toBe("pass");
    }
  });

  it("makes a verified QR showable, and only with the graph it judged", () => {
    const s = solved("Find the kinetic energy of a 2 kg ball moving at 5 m/s.");
    const base: QuestionRepresentation = {
      qrVersion: 1,
      id: qrId(s.stem),
      text: { stem: s.stem },
      track: "CBSE",
      quantities: s.u.quantities,
      target: s.u.target,
      concepts: [],
      provenance: {
        source: "eie-test",
        tier: "internal",
        permittedUses: ["store", "display"],
        aiGenerated: false,
      },
      trace: [],
    };
    let qr = withPart(
      base,
      "EIE-03",
      { solution: s.graph },
      { version: "t", outcome: "ok", used: [] },
    );
    expect(showableAsCorrect(qr)).toBe(false);
    qr = withPart(
      qr,
      "EIE-04",
      { verdict: check(s) },
      { version: VERIFIER_VERSION, outcome: "ok", used: [] },
    );
    expect(validateQR(qr)).toEqual([]);
    expect(showableAsCorrect(qr)).toBe(true);
    const changed = { ...qr, solution: edit(s.graph, "answer", (n) => (n.note = "changed")) };
    expect(showableAsCorrect(changed)).toBe(false);
  });

  it("leaves a sign inferred from wording unverified, never verified", () => {
    const v = check(
      solved("A car moving at 20 m/s decelerates at 2 m/s^2. Find its velocity after 5 s."),
    );
    expect(v.status).toBe("unverified");
    expect(outcome(v, "given_provenance")).toBe("inconclusive");
  });

  it("refutes a changed value, a wrong constant, a changed formula and a wrong answer node", () => {
    const s = solved(
      "A ball is projected at 30 degrees with a speed of 20 m/s. Find its horizontal range.",
    );
    expect(
      check(
        s,
        edit(s.graph, "sci_R", (n) => (n.value = n.value! * 1.001)),
      ).status,
    ).toBe("refuted");
    expect(
      check(
        s,
        edit(s.graph, "sci_g", (n) => (n.value = 10)),
      ).status,
    ).toBe("refuted");
    expect(
      check(
        s,
        edit(s.graph, "sci_R", (n) => (n.ref = "phy.proj.max_height")),
      ).status,
    ).toBe("refuted");
    const wrongNode = edit(s.graph, "answer", (n) => {
      n.inputs = ["sci_u"];
      n.expr = "sci_u";
      n.value = 20;
      n.unit = "m/s";
    });
    const v = check(s, wrongNode);
    expect(v.status).toBe("refuted");
    expect(outcome(v, "target_match")).toBe("fail");
  });

  it("refutes a formula transcribed wrongly even when the graph is self-consistent", () => {
    const s = solved("Find the kinetic energy of a 2 kg ball moving at 5 m/s.");
    const g = edit(s.graph, "sci_K", (n) => {
      n.expr = "sci_m * sci_v^2";
      n.value = 50;
    });
    const a = g.nodes.find((n) => n.id === "answer")!;
    a.value = 50;
    const v = check(s, g);
    expect(outcome(v, "recompute_independent")).toBe("pass");
    expect(outcome(v, "back_substitution")).toBe("fail");
    expect(v.status).toBe("refuted");
  });

  it("refutes a value bound against the question's own wording", () => {
    const s = solved(
      "A cyclist speeds up uniformly from 4 m/s to 10 m/s in 3 s. Find the acceleration.",
    );
    const g = structuredClone(s.graph);
    const u = g.nodes.find((n) => n.id === "sci_u")!;
    const v = g.nodes.find((n) => n.id === "sci_v")!;
    [u.value, v.value] = [v.value, u.value];
    const a = g.nodes.find((n) => n.id === "sci_a")!;
    a.value = (v.value! - u.value!) / 3;
    g.nodes.find((n) => n.id === "answer")!.value = a.value;
    expect(check(s, g).status).toBe("refuted");
  });

  it("refutes a value that is not in the question and an answer in the wrong unit", () => {
    const s = solved("Find the kinetic energy of a 2 kg ball moving at 5 m/s.");
    expect(
      check(
        s,
        edit(s.graph, "sci_m", (n) => (n.value = 3)),
      ).status,
    ).toBe("refuted");
    expect(
      check(
        s,
        edit(s.graph, "answer", (n) => (n.unit = "kJ")),
      ).status,
    ).toBe("refuted");
  });

  it("never verifies the review's wrong graphs (re-review of eie-04/1)", () => {
    const s = solved(
      "A car moving at 5 m/s accelerates uniformly at 2 m/s^2 for 3 s. Find its final velocity.",
    );
    // An extra compute step reported as the answer: not unit-checked, so never verified.
    const g = structuredClone(s.graph);
    const ai = g.nodes.findIndex((n) => n.id === "answer");
    g.nodes.splice(ai, 0, {
      id: "x_c",
      kind: "compute",
      expr: "sci_u * sci_t",
      inputs: ["sci_u", "sci_t"],
      value: 15,
      unit: "m/s",
      assumes: [],
    });
    Object.assign(g.nodes[ai + 1]!, { inputs: ["x_c"], expr: "x_c", value: 15 });
    expect(check(s, g).status).not.toBe("verified");
    // "3 s" bound as u and "5 m/s" as t: same numbers, wrong kinds.
    const swapped = structuredClone(s.graph);
    swapped.nodes.find((n) => n.id === "sci_u")!.value = 3;
    swapped.nodes.find((n) => n.id === "sci_t")!.value = 5;
    swapped.nodes.find((n) => n.id === "sci_v")!.value = 13;
    swapped.nodes.find((n) => n.id === "answer")!.value = 13;
    expect(check(s, swapped).status).toBe("refuted");
    // The answer repeats a given.
    const repeat = edit(s.graph, "answer", (n) => {
      Object.assign(n, { inputs: ["sci_u"], expr: "sci_u", value: 5 });
    });
    expect(check(s, repeat).status).not.toBe("verified");
    // A library constant bound to a variable it is not.
    const misbound = edit(s.graph, "sci_a", (n) => {
      Object.assign(n, { kind: "constant", ref: "const.g_n", value: 9.80665 });
    });
    const v = misbound.nodes.find((n) => n.id === "sci_v")!;
    v.value = 5 + 9.80665 * 3;
    misbound.nodes.find((n) => n.id === "answer")!.value = v.value;
    expect(check(s, misbound).status).toBe("refuted");
  });

  it("does not take 'a bus stop' as coming to rest, and wants every stated quantity used", () => {
    const stem =
      "A car moving at 12 m/s has an acceleration of -2 m/s^2. Find the time it takes to reach a bus stop 27 m ahead.";
    const u = understand(stem);
    const g: SolutionGraph = {
      nodes: [
        { id: "sci_u", kind: "given", value: 12, unit: "m/s", inputs: [], assumes: [] },
        { id: "sci_v", kind: "given", value: 0, unit: "m/s", inputs: [], assumes: [] },
        { id: "sci_a", kind: "given", value: -2, unit: "m/s^2", inputs: [], assumes: [] },
        {
          id: "sci_t",
          kind: "formula",
          ref: "phy.kin.v_from_u_a_t",
          equation: "sci_v - (sci_u + sci_a * sci_t)",
          inputs: ["sci_v", "sci_u", "sci_a"],
          value: 6,
          unit: "s",
          assumes: [],
        },
        {
          id: "answer",
          kind: "answer",
          expr: "sci_t",
          inputs: ["sci_t"],
          value: 6,
          unit: "s",
          assumes: [],
        },
      ],
      answer: "answer",
      producedBy: { engine: "EIE-03", version: "t", knowledgeVersion: "t" },
    };
    const v = verifySolution({ graph: g, stem, quantities: u.quantities, target: u.target }, kb);
    expect(v.status).not.toBe("verified");
  });

  it("closes the third review's cases: no wrong pipeline answer is verified", () => {
    // A fresh reviewer found these stems verified with a wrong answer (eie-04/3, eie-03/5).
    const stems = REVIEW_PROBES.round3!;
    for (const stem of stems) {
      const u = understand(stem);
      const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
      if (out.status !== "solved") continue;
      const v = verifySolution(
        { graph: out.graph, stem, quantities: u.quantities, target: u.target },
        kb,
      );
      expect(v.status, stem).not.toBe("verified");
    }
    // The verifier alone, on the solver's earlier graph for the two-phase stem:
    // one stated "5 s" is unused, and the question asks for a total.
    const twoPhase = stems[0]!;
    const tu = understand(twoPhase);
    const simple =
      "A car starts from rest and accelerates at 2 m/s^2 for 5 s. Find the distance covered.";
    const su = understand(simple);
    const g = solveQuestion({ stem: simple, quantities: su.quantities, target: su.target }, kb);
    expect(g.status).toBe("solved");
    if (g.status === "solved")
      expect(
        verifySolution(
          { graph: g.graph, stem: twoPhase, quantities: tu.quantities, target: tu.target },
          kb,
        ).status,
      ).not.toBe("verified");
  });

  it("leaves the P1-M8 formulas unverified until cleared, with the right values and no false alarm", () => {
    const cases: [string, number][] = [
      ["A body of mass 2 kg moves with a velocity of 3 m/s. Find its momentum.", 6],
      ["Find the energy of a photon of frequency 5e14 Hz.", 6.62607015e-34 * 5e14],
      [
        "A ball of mass 0.5 kg is raised to a height of 10 m. Find its potential energy.",
        0.5 * 9.80665 * 10,
      ],
      ["A capacitor of capacitance 2e-6 F is charged to 10 V. Find the charge.", 2e-5],
      [
        "A first-order reaction has a rate constant of 0.0693 s^-1. Find its half-life.",
        Math.LN2 / 0.0693,
      ],
      [
        "Find the period of oscillation of a simple pendulum of length 1 m. Take g = 9.8 m/s^2.",
        2 * Math.PI * Math.sqrt(1 / 9.8),
      ],
      ["A car moves at 20 m/s in a circle of radius 100 m. Find its centripetal acceleration.", 4],
      [
        "A force of 20 N acts on a box in the direction of motion. The box moves 4 m. Find the work done by the force.",
        80,
      ],
    ];
    for (const [stem, want] of cases) {
      const s = solved(stem);
      const v = check(s);
      expect(v.status, stem).toBe("unverified");
      expect(
        v.checks.some((c) => c.outcome === "fail"),
        stem,
      ).toBe(false);
      expect(outcome(v, "target_match"), stem).toBe("inconclusive");
      expect(v.checks.find((c) => c.method === "target_match")?.detail, stem).toMatch(
        /not yet cleared/,
      );
      const answer = s.graph.nodes.find((n) => n.id === s.graph.answer)!;
      expect(Math.abs((answer.value ?? NaN) - want) / Math.abs(want), stem).toBeLessThan(1e-6);
    }
    // A solution's mass is not the solvent's.
    expect(
      check(
        solved("Find the molality of a solution containing 2 mol of urea in 500 g of solution."),
      ).status,
    ).toBe("unverified");
  });

  it("never verifies the P1-M8 reviews' wrong answers", { timeout: 30_000 }, () => {
    for (const stem of REVIEW_PROBES.p1m8!) {
      const u = understand(stem);
      const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
      if (out.status !== "solved") continue;
      const v = verifySolution(
        { graph: out.graph, stem, quantities: u.quantities, target: u.target },
        kb,
      );
      expect(v.status, stem).not.toBe("verified");
    }
  });

  it(
    "closes the fourth to sixth reviews' cases: closed vocabulary, characters, two things, quadratic sign, other units",
    { timeout: 30_000 },
    () => {
      for (const stem of [
        ...REVIEW_PROBES.round4!,
        ...REVIEW_PROBES.round5!,
        ...REVIEW_PROBES.round6!,
      ]) {
        const u = understand(stem);
        const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
        if (out.status !== "solved") continue;
        const v = verifySolution(
          { graph: out.graph, stem, quantities: u.quantities, target: u.target },
          kb,
        );
        expect(v.status, stem).not.toBe("verified");
      }
      for (const stem of REVIEW_CORRECT) {
        const u = understand(stem);
        const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
        if (out.status !== "solved") continue;
        expect(
          verifySolution({ graph: out.graph, stem, quantities: u.quantities, target: u.target }, kb)
            .status,
          stem,
        ).not.toBe("refuted");
      }
      // A correct answer asked in another unit of the same dimension is not refuted.
      for (const stem of [
        "A scooter starts from rest and accelerates at 2 m/s^2. Find its speed after 3 s, measured in km/h.",
        "A 12 V battery is connected to a 4 ohm resistor. Find the current in mA.",
      ]) {
        const u = understand(stem);
        const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
        expect(out.status, stem).toBe("solved");
        if (out.status === "solved")
          expect(
            verifySolution(
              { graph: out.graph, stem, quantities: u.quantities, target: u.target },
              kb,
            ).status,
            stem,
          ).toBe("verified");
      }
    },
  );

  it("closes the second review's cases: angle reference, particle constants, u/v order", () => {
    // The solver abstains on an angle measured from the vertical ...
    const angleStem =
      "A ball is projected with a speed of 20 m/s at an angle of 30 degrees with the vertical. Find its time of flight.";
    const au = understand(angleStem);
    expect(
      solveQuestion({ stem: angleStem, quantities: au.quantities, target: au.target }, kb).status,
    ).toBe("abstained");
    // ... and EIE-04 refutes a graph that reads it as above the horizontal.
    const above = solved(
      "A ball is projected with a speed of 20 m/s at an angle of 30 degrees. Find its time of flight.",
    );
    const v1 = verifySolution(
      { graph: above.graph, stem: angleStem, quantities: au.quantities, target: au.target },
      kb,
    );
    expect(v1.status).toBe("refuted");
    // An electron's mass is never "the mass" of a proton.
    const ke = solved("Find the kinetic energy of a 2 kg ball moving at 5 m/s.");
    const proton = "A proton moves at 6e5 m/s. Find its kinetic energy.";
    const pu = understand(proton);
    const g = structuredClone(ke.graph);
    Object.assign(
      g.nodes.find((n) => n.id === "sci_m")!,
      {
        kind: "constant",
        ref: "const.m_e",
        value: 9.1093837015e-31,
      },
    );
    g.nodes.find((n) => n.id === "sci_v")!.value = 6e5;
    const K = (9.1093837015e-31 * 36e10) / 2;
    g.nodes.find((n) => n.id === "sci_K")!.value = K;
    g.nodes.find((n) => n.id === "answer")!.value = K;
    expect(
      verifySolution({ graph: g, stem: proton, quantities: pu.quantities, target: pu.target }, kb)
        .status,
    ).not.toBe("verified");
    // Both ends of the motion stated without wording that orders them: not verified.
    const order =
      "After 5 s of uniform acceleration a car moving at 10 m/s reaches 30 m/s. Find its acceleration.";
    const ou = understand(order);
    const sw = solved(
      "A cyclist speeds up uniformly from 10 m/s to 30 m/s in 5 s. Find the acceleration.",
    );
    const swapped = structuredClone(sw.graph);
    swapped.nodes.find((n) => n.id === "sci_u")!.value = 30;
    swapped.nodes.find((n) => n.id === "sci_v")!.value = 10;
    swapped.nodes.find((n) => n.id === "sci_a")!.value = -4;
    swapped.nodes.find((n) => n.id === "answer")!.value = -4;
    expect(
      verifySolution(
        { graph: swapped, stem: order, quantities: ou.quantities, target: ou.target },
        kb,
      ).status,
    ).not.toBe("verified");
  });

  it("refutes a malformed graph", () => {
    const s = solved("Find the kinetic energy of a 2 kg ball moving at 5 m/s.");
    const g = edit(s.graph, "sci_K", (n) => (n.inputs = ["nowhere"]));
    expect(check(s, g).status).toBe("refuted");
  });

  it("catches every planted error kind on a multi-kind graph", () => {
    const s = solved(
      "A body starts from rest with a uniform acceleration of 4 m/s^2. How long does it take to cover 50 m?",
    );
    const ms = mutants(s.graph, s.u.quantities, kb);
    expect(ms.length).toBeGreaterThan(5);
    for (const m of ms)
      expect(check(s, m.graph).status, `${m.kind}: ${m.note}`).not.toBe("verified");
    expect(new Set(ms.map((m) => m.kind)).size).toBeGreaterThan(5);
    expect(MUTATION_KINDS).toContain("formula_altered");
  }, 60_000);
});
