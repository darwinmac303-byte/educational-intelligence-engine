import { describe, expect, it } from "vitest";
import { loadKnowledge } from "../../knowledge/load";
import { showableAsCorrect, validateGraph, qrId, withPart } from "../qr/invariants";
import type { QuestionRepresentation } from "../qr/types";
import { understand } from "../understand/understand";
import { solveQuestion, type SolverKnowledge } from "./solver";
import { scoreItem, tally } from "./score";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb: SolverKnowledge = {
  version: loaded.version,
  formulas: loaded.base.formulas,
  constants: loaded.base.constants,
};
const solve = (stem: string, k: SolverKnowledge = kb) => {
  const u = understand(stem);
  return solveQuestion({ stem, quantities: u.quantities, target: u.target }, k);
};

describe("EIE-03 solver core", () => {
  it("chains one formula forward", () => {
    const r = solve(
      "A car accelerates uniformly from 10 m/s to 30 m/s in 5 s. Find its acceleration.",
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.value).toBeCloseTo(4, 12);
    expect(r.symbol).toBe("a");
    expect(r.used).toEqual(["phy.kin.v_from_u_a_t"]);
    expect(validateGraph(r.graph)).toEqual([]);
  });

  it("reads 'from rest' as u = 0 and solves a formula for a non-defined variable", () => {
    const r = solve(
      "A body starts from rest with a uniform acceleration of 4 m/s^2. How long does it take to cover 50 m?",
    );
    expect(r.status === "solved" && r.value).toBeCloseTo(5, 9);
    if (r.status !== "solved") return;
    const given = r.graph.nodes.find((n) => n.id === "sci_u");
    expect(given?.note).toMatch(/from rest/);
  });

  it("converts units in and out (km/h, g, mL)", () => {
    expect(
      solve("A car accelerates from 36 km/h to 54 km/h in 5 s. Find its acceleration."),
    ).toMatchObject({
      status: "solved",
      value: 1,
    });
    const m = solve(
      "0.25 mol of NaOH is dissolved to make 500 mL of solution. Calculate the molarity of the solution.",
    );
    expect(m.status === "solved" && m.value).toBeCloseTo(0.5, 12);
    expect(m.status === "solved" && m.unit).toBe("mol/L");
  });

  it("uses a library constant only when the question gives none, and records it", () => {
    const r = solve(
      "A projectile is launched at 25 m/s at 45° above the horizontal. Find its time of flight.",
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.used).toContain("const.g_n");
    expect(r.graph.nodes.find((n) => n.kind === "constant")?.ref).toBe("const.g_n");
  });

  it("reads ΔH, ΔS and ΔG as the library's dH, dS, dG", () => {
    const r = solve("For a reaction, ΔH = -40 kJ/mol and ΔS = -100 J/(mol K). Find ΔG at 300 K.");
    expect(r.status === "solved" && r.value).toBeCloseTo(-10000, 6);
  });

  it("abstains when no library quantity is asked for", () => {
    expect(solve("Find the pH of a 0.01 M HCl solution.")).toMatchObject({ status: "abstained" });
    // Centripetal acceleration joined the library in P1-M8; a magnetic field has not.
    expect(
      solve(
        "Find the magnetic field at the centre of a circular loop of radius 0.1 m carrying 2 A.",
      ),
    ).toMatchObject({ status: "abstained" });
  });

  it("solves P1-M8 formulas and never binds a value to an unrelated formula", () => {
    const value = (stem: string) => {
      const r = solve(stem);
      return r.status === "solved" ? r.value : r.reason;
    };
    expect(
      value("A body moving in a circle of radius 2 m at 4 m/s. Find its centripetal acceleration."),
    ).toBe(8);
    expect(value("Find the momentum of a 0.2 kg ball moving at 15 m/s.")).toBeCloseTo(3, 9);
    // An orbital period is not a pendulum's: no formula for it, so abstain.
    expect(
      solve("A satellite orbits at height 600 km above the Earth. Find its orbital period."),
    ).toMatchObject({ status: "abstained" });
  });

  it("uses the Planck and Avogadro constants from the Knowledge Layer", () => {
    const e = solve("Find the energy of a photon of frequency 5e14 Hz.");
    expect(e.status).toBe("solved");
    if (e.status === "solved") expect(e.value).toBeCloseTo(6.62607015e-34 * 5e14, 40);
    const n = solve("Find the number of molecules in 2 mol of water.");
    expect(n.status).toBe("solved");
    if (n.status === "solved") expect(n.value).toBeCloseTo(2 * 6.02214076e23, -14);
  });

  it("prunes readings only past the limit, and labels a value placed by formula fit", () => {
    const given = (stem: string) => {
      const r = solve(stem);
      if (r.status !== "solved") return [];
      return r.graph.nodes.filter((n) => n.kind === "given").map((n) => n.note ?? "");
    };
    const FIT = "(role not stated; chosen by fit with one formula)";
    // Under the limit: no pruning, so no value is labelled.
    expect(
      given("A car accelerates uniformly from 10 m/s to 30 m/s in 5 s. Find its acceleration."),
    ).not.toContainEqual(expect.stringContaining(FIT));
    // Past the limit: the answer stands (all readings agree) but is labelled, so EIE-04
    // can never verify it.
    expect(
      given("A car moving at 20 m/s decelerates at 2 m/s^2. Find its speed after covering 75 m."),
    ).toContainEqual(expect.stringContaining(FIT));
    // A length with no role ("held 3 m above") bound as the radius: labelled, never clean.
    const held = solve(
      "A 2 kg ball moving in a circle at 4 m/s is held 3 m above. Find the centripetal force.",
    );
    expect(held.status).toBe("solved");
    if (held.status === "solved")
      expect(held.graph.nodes.some((n) => n.kind === "given" && (n.note ?? "").includes(FIT))).toBe(
        true,
      );
  });

  it("abstains when the equation has two roots in the domain", () => {
    // Range 20 m at 20 m/s: two launch angles (θ and 90° − θ) give it.
    const r = solve(
      "A ball launched at 20 m/s lands 20 m away on level ground. Find the launch angle in radians. Take g = 10 m/s^2.",
    );
    expect(r.status).toBe("abstained");
  });

  it("abstains when the same quantity is given two different values", () => {
    const r = solveQuestion(
      {
        stem: "A body accelerates.",
        quantities: [
          { symbol: "u", value: 2, unit: "m/s", si: 2, span: [0, 1] },
          { symbol: "u", value: 3, unit: "m/s", si: 3, span: [0, 1] },
          { symbol: "a", value: 1, unit: "m/s^2", si: 1, span: [0, 1] },
          { symbol: "t", value: 1, unit: "s", si: 1, span: [0, 1] },
        ],
        target: { kind: "numeric", description: "final velocity" },
      },
      kb,
    );
    expect(r).toMatchObject({ status: "abstained", reason: "conflicting_values" });
  });

  it("never makes an answer showable as correct: no verdict exists before EIE-04", () => {
    const stem = "Find the kinetic energy of a 0.5 kg ball moving at 12 m/s.";
    const r = solve(stem);
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    const qr: QuestionRepresentation = withPart(
      {
        qrVersion: 1,
        id: qrId(stem),
        text: { stem },
        track: "CBSE",
        quantities: [],
        concepts: [],
        provenance: {
          source: "t",
          tier: "internal",
          permittedUses: ["display"],
          aiGenerated: false,
        },
        trace: [],
      },
      "EIE-03",
      { solution: r.graph },
      { version: "t", outcome: "ok", used: [] },
    );
    expect(showableAsCorrect(qr)).toBe(false);
  });

  it("skips a formula whose units the engine cannot read", () => {
    const k: SolverKnowledge = {
      version: "t",
      constants: [],
      formulas: [
        {
          id: "bad",
          subject: "physics",
          defines: "v",
          expr: "u",
          variables: [
            { symbol: "v", meaning: "final velocity", unit: "furlong" },
            { symbol: "u", meaning: "initial velocity", unit: "m/s" },
          ],
          validity: ["x"],
        },
      ],
    };
    expect(solve("A car moves at 5 m/s. Find its final velocity.", k).status).toBe("abstained");
  });
});

describe("EIE-03 regressions from the independent review", () => {
  const value = (stem: string) => {
    const r = solve(stem);
    return r.status === "solved" ? r.value : r.reason;
  };

  it("does not read 'moving at' as the final velocity and then answer for u", () => {
    expect(
      value("A car moving at 20 m/s accelerates at 2 m/s^2 for 5 s. Find the final velocity."),
    ).toBe(30);
    expect(
      value(
        "A scooter is moving at 10 m/s. It accelerates at 1 m/s^2 for 4 s. Find its final velocity.",
      ),
    ).toBe(14);
    // Never the 10 m/s or 75 m the first version returned.
    expect(
      value("A car moving at 20 m/s accelerates at 2 m/s^2 for 5 s. Find the distance covered."),
    ).not.toBe(75);
  });

  it("keeps SI-scale magnitudes instead of rounding them to zero", () => {
    const m = value(
      "An electron has a kinetic energy of 1.6e-19 J and moves at 6e5 m/s. Find its mass.",
    );
    expect(m).toBeCloseTo((2 * 1.6e-19) / 36e10, 40);
    expect(
      value(
        "A force of 3e-12 N acts on a particle, giving it an acceleration of 2 m/s^2. Find its mass.",
      ),
    ).toBeCloseTo(1.5e-12, 25);
  });

  it("abstains on givens outside the formulas' domains", () => {
    expect(value("A ball is thrown at 20 m/s at 120° to the horizontal. Find its range.")).toBe(
      "out_of_domain",
    );
    expect(
      value(
        "A ball is thrown at 20 m/s at 30° to the horizontal. Find the time of flight. Take g = -10 m/s^2.",
      ),
    ).toBe("out_of_domain");
  });

  it("does not assume Earth's g elsewhere", () => {
    expect(
      typeof value(
        "A ball is thrown at 20 m/s at 30° to the horizontal on the Moon. Find its range.",
      ),
    ).toBe("string");
  });

  it("does not pick one of two times through the square-root route", () => {
    expect(
      typeof value(
        "A body has initial velocity 10 m/s and acceleration -2 m/s^2. How long does it take to cover 21 m?",
      ),
    ).toBe("string");
  });

  it("does not report displacement as distance when the body turns back", () => {
    expect(
      typeof value(
        "A car has an initial velocity of 20 m/s and an acceleration of -2 m/s^2. Find the distance travelled in 15 s.",
      ),
    ).toBe("string");
    // No turning back from rest: distance = displacement.
    expect(
      value("How far does a car starting from rest travel in 4 s with an acceleration of 2 m/s^2?"),
    ).toBe(16);
  });
});

describe("EIE-03 regressions from the re-review", () => {
  const value = (stem: string) => {
    const r = solve(stem);
    return r.status === "solved" ? r.value : r.reason;
  };

  it("takes deceleration wording as a negative acceleration", () => {
    expect(
      value("A car moving at 20 m/s decelerates at 2 m/s^2. Find its velocity after 5 s."),
    ).toBe(10);
    expect(
      value("A car moving at 25 m/s slows down at 5 m/s^2. Find the velocity after 2 s."),
    ).toBe(15);
    expect(
      value(
        "A body moving at 15 m/s is uniformly retarded at 3 m/s^2. Find its velocity after 2 s.",
      ),
    ).toBe(9);
    expect(
      value("A car moving at 20 m/s decelerates at 2 m/s^2. Find its speed after covering 75 m."),
    ).toBe(10);
    expect(
      value(
        "A car moving at 20 m/s brakes with a deceleration of 4 m/s^2. Find the time taken to stop.",
      ),
    ).toBe(5);
    // Never 525 m (the body stops at 10 s).
    expect(
      value("A car moving at 20 m/s decelerates at 2 m/s^2. Find the distance covered in 15 s."),
    ).not.toBe(525);
  });

  it("does not bind a bare 'velocity' to the final velocity alone", () => {
    // Was 187.5 m (30 m/s read as v); both readings are tried and disagree.
    expect(
      value(
        "A train moving with a velocity of 30 m/s has a deceleration of 3 m/s^2. Find the distance covered in 5 s.",
      ),
    ).not.toBe(187.5);
    expect(
      value(
        "A car has a velocity of 20 m/s and accelerates at 2 m/s^2. Find the velocity after 3 s.",
      ),
    ).toBe(26);
  });

  it("negates only when the nearest motion word is a deceleration, and never guesses the sign", () => {
    expect(
      value(
        "The brakes of a car fail and it accelerates at 2 m/s^2 from 10 m/s. Find its velocity after 5 s.",
      ),
    ).not.toBe(0);
    expect(
      value("A car moving at 20 m/s decelerates at -2 m/s^2. Find its velocity after 3 s."),
    ).not.toBe(26);
    for (const middle of [
      "has a uniform 2 m/s^2 deceleration",
      "has an acceleration of 2 m/s^2 opposite to its motion",
      "reduces its speed at a rate of 2 m/s^2",
      "is slowing at 2 m/s^2",
      "experiences a braking acceleration of 2 m/s^2",
      "experiences a negative acceleration of 2 m/s^2",
      "is losing speed at 2 m/s^2",
      "has its speed decreasing at 2 m/s^2",
      "decreases its velocity uniformly at 2 m/s^2",
      "has a uniform acceleration of magnitude 2 m/s^2 and its speed falls",
    ]) {
      const v = value(`A car moving at 20 m/s ${middle}. Find its velocity after 5 s.`);
      expect(v === 10 || typeof v === "string", middle).toBe(true);
    }
  });

  it("never uses a positive acceleration that is given with a direction", () => {
    for (const [stem, wrong] of [
      [
        "A ball is thrown vertically upward with a velocity of 20 m/s. Its acceleration is 10 m/s^2 downward. Find its velocity after 3 s.",
        50,
      ],
      [
        "A ball is thrown vertically upward at 20 m/s and accelerates downward at 10 m/s^2. Find its velocity after 3 s.",
        50,
      ],
      [
        "A ball is thrown vertically upward with initial velocity 20 m/s. Taking acceleration 10 m/s^2 towards the ground, find its displacement after 3 s.",
        105,
      ],
      [
        "A ball is projected upwards with initial velocity 20 m/s under an acceleration of 10 m/s^2. Find its velocity after 3 s.",
        50,
      ],
      [
        "A stone is thrown up with initial velocity 15 m/s; the acceleration is 10 m/s^2 vertically down. Find its velocity after 2 s.",
        35,
      ],
      [
        "A car moving north at 20 m/s has an acceleration of 2 m/s^2 towards the south. Find its velocity after 5 s.",
        30,
      ],
      [
        "A car moving at 20 m/s has an acceleration of 2 m/s^2 in the backward direction. Find its velocity after 5 s.",
        30,
      ],
      [
        "A particle moving with initial velocity 20 m/s is subjected to an acceleration of 2 m/s^2 directed backwards. Find its velocity after 5 s.",
        30,
      ],
    ] as const) {
      expect(value(stem), stem).not.toBe(wrong);
    }
  });

  it("never reads a bare 'acceleration' of a moving body as along the motion", () => {
    for (const [stem, wrong] of [
      [
        "A car moving at 20 m/s has an acceleration of 2 m/s^2 opposing its motion. Find its velocity after 5 s.",
        30,
      ],
      [
        "A car moving at 20 m/s experiences a resistive acceleration of 2 m/s^2. Find its velocity after 5 s.",
        30,
      ],
      [
        "A block sliding at 6 m/s on a rough floor has an acceleration of 2 m/s^2 due to friction. Find its velocity after 2 s.",
        10,
      ],
      [
        "A puck sliding at 6 m/s experiences friction, an acceleration of magnitude 2 m/s^2. Find its velocity after 2 s.",
        10,
      ],
      [
        "An electron moving at 2e6 m/s enters an opposing electric field that gives it an acceleration of 1e12 m/s^2. Find its velocity after 1e-6 s.",
        3e6,
      ],
      [
        "A car moving at 20 m/s reverses its motion with an acceleration of 2 m/s^2. Find its velocity after 15 s.",
        50,
      ],
      [
        "A ball is hurled skyward at 20 m/s with an acceleration of 10 m/s^2 due to gravity. Find its velocity after 3 s.",
        50,
      ],
      [
        "A rocket rises at 20 m/s when its engine cuts off; it then has an acceleration of 10 m/s^2 due to gravity. Find its velocity after 3 s.",
        50,
      ],
      ["A ball rises with 20 m/s; acceleration 10 m/s^2. Find its velocity after 3 s.", 50],
      [
        "A ball is shot skyward at 20 m/s. Given an acceleration of 9.8 m/s^2, find its velocity after 3 s.",
        49.4,
      ],
      ["A cart moving at 3 m/s has an acceleration of 1 m/s^2. Find its velocity after 2 s.", 5],
    ] as const) {
      const v = value(stem);
      expect(typeof v === "number" && Math.abs(v - wrong) < 1e-6, stem).toBe(false);
    }
  });

  it("never reports a negative value as a speed or distance", () => {
    for (const stem of [
      "A body has initial velocity 10 m/s and acceleration -2 m/s^2. Find its speed after 8 s.",
      "A body has initial velocity -5 m/s and acceleration 2 m/s^2. Find its speed after 1 s.",
      "A body has initial velocity 10 m/s and acceleration -2 m/s^2. Find the magnitude of its velocity after 8 s.",
      "A car at -20 m/s has an acceleration of 2 m/s^2. Find its speed after 5 s.",
      "A body has initial velocity -10 m/s and acceleration -2 m/s^2. Find the distance travelled in 3 s.",
      "A body has initial velocity -10 m/s and acceleration -2 m/s^2. How far does it travel in 3 s?",
      "A body has initial velocity -10 m/s and acceleration 0 m/s^2. Find the distance covered in 3 s.",
    ]) {
      const v = value(stem);
      expect(typeof v === "number" && v < 0, stem).toBe(false);
    }
  });

  it("applies a formula's domain only to that formula", () => {
    // Launch speed u ≥ 0 in the projectile formulas must not forbid a negative initial velocity.
    expect(
      value(
        "A body has initial velocity -5 m/s and acceleration 2 m/s^2. Find its velocity after 4 s.",
      ),
    ).toBe(3);
  });
});

describe("solver scoring", () => {
  const item = (expect: "abstain" | { value: number; unit: string; rel_tol: number }) =>
    ({ id: "x", track: "CBSE", stem: "s", expect }) as const;
  const solved = (value: number, unit: string) =>
    ({
      status: "solved",
      value,
      unit,
      symbol: "v",
      used: [],
      readings: 1,
      graph: {
        nodes: [],
        answer: "a",
        producedBy: { engine: "EIE-03", version: "t", knowledgeVersion: "t" },
      },
    }) as never;
  const abstained = { status: "abstained", reason: "no_plan", detail: "" } as const;

  it("compares in SI with the relative tolerance", () => {
    expect(scoreItem(item({ value: 72, unit: "km/h", rel_tol: 0.01 }), solved(20, "m/s"))).toBe(
      "correct",
    );
    expect(scoreItem(item({ value: 72, unit: "km/h", rel_tol: 0.01 }), solved(21, "m/s"))).toBe(
      "wrong",
    );
    expect(scoreItem(item({ value: 1, unit: "m", rel_tol: 0.01 }), solved(1, "s"))).toBe("wrong");
  });

  it("separates safe abstentions from answers that should not have been given", () => {
    expect(scoreItem(item("abstain"), abstained)).toBe("correct_abstain");
    expect(scoreItem(item("abstain"), solved(1, "m"))).toBe("should_abstain");
    expect(scoreItem(item({ value: 1, unit: "m", rel_tol: 0.01 }), abstained)).toBe("abstained");
    expect(tally(["correct", "wrong", "abstained", "should_abstain"])).toMatchObject({
      answerable: 3,
      coverage: 1 / 3,
      precision: 1 / 3,
    });
    expect(tally([]).coverage).toBeNull();
  });
});
