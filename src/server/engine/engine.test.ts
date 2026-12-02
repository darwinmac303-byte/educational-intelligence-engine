import { buildIndex as _bi, classifyHierarchical, classifySubject } from "./classify";
import { describe, expect, it } from "vitest";
import { buildIndex, type SyllabusEntry } from "./classify";
import { calibrate, estimateDifficulty, levelFromLogit } from "./difficulty";
import { createEngine } from "./engine";
import { ScriptedProvider } from "./provider";
import { solveWithReference } from "./solve";
import type { ReferenceSolution } from "./types";

const projectile: ReferenceSolution = {
  parameters: { u: 20, g: 10, theta: 30 },
  steps: [
    { name: "T", expr: "2 u sin(rad(theta)) / g", unit: "s", explanation: "Time of flight" },
    { name: "R", expr: "u cos(rad(theta)) T", unit: "m" },
  ],
  answer: "R",
};

describe("reference solutions", () => {
  it("computes the answer and confirms a correct key", () => {
    const r = solveWithReference(projectile, { type: "numerical", value: 34.64, unit: "m" });
    expect(r.confidence).toBe("verified");
    expect(r.steps.map((s) => s.name)).toEqual(["T", "R"]);
    expect(r.steps[1]?.value).toBeCloseTo((20 * 20 * Math.sin(Math.PI / 3)) / 10, 6);
  });

  it("flags a key that disagrees with the computation", () => {
    const r = solveWithReference(projectile, { type: "numerical", value: 40, unit: "m" });
    expect(r.confidence).toBe("key_mismatch");
  });

  it("selects the MCQ option matching the computed value", () => {
    const mcq: ReferenceSolution = {
      ...projectile,
      optionValues: { A: 20, B: 34.641, C: 40, D: 17.32 },
    };
    expect(solveWithReference(mcq, { type: "mcq_single", correct: "B" }).confidence).toBe(
      "verified",
    );
    expect(solveWithReference(mcq, { type: "mcq_single", correct: "C" }).confidence).toBe(
      "key_mismatch",
    );
  });

  it("reports broken solutions as unverified instead of throwing", () => {
    const broken: ReferenceSolution = {
      parameters: {},
      steps: [{ name: "x", expr: "y + 1" }],
      answer: "x",
    };
    expect(solveWithReference(broken, null).confidence).toBe("unverified");
    const redefine: ReferenceSolution = {
      parameters: { g: 9.8 },
      steps: [{ name: "g", expr: "10" }],
      answer: "g",
    };
    expect(solveWithReference(redefine, null).confidence).toBe("unverified");
  });
});

describe("engine facade", () => {
  it("labels answers unverified when no provider is configured", async () => {
    const engine = createEngine();
    const r = await engine.solve({
      id: "q1",
      type: "integer",
      stem: "?",
      trackCode: "JEE_MAIN",
      key: { type: "integer", value: 3 },
      solution: null,
    });
    expect(r.confidence).toBe("unverified");
    expect(r.source).toBe("none");
  });

  it("checks a provider's answer against the key and never trusts it blindly", async () => {
    const engine = createEngine({
      provider: new ScriptedProvider(new Map([["q1", { type: "text", text: "4" }]])),
    });
    const q = {
      id: "q1",
      type: "integer" as const,
      stem: "?",
      trackCode: "NEET_UG",
      solution: null,
    };
    expect((await engine.solve({ ...q, key: { type: "integer", value: 4 } })).confidence).toBe(
      "consistent_with_key",
    );
    expect((await engine.solve({ ...q, key: { type: "integer", value: 5 } })).confidence).toBe(
      "key_mismatch",
    );
    expect((await engine.solve({ ...q, key: null })).confidence).toBe("unverified");
  });
});

const entries: SyllabusEntry[] = [
  {
    subjectCode: "PHY",
    chapterCode: "PHY-KIN",
    chapterName: "Kinematics",
    unitName: "Mechanics",
    topicCode: "T1",
    topicText: "Projectile motion, horizontal range, time of flight, uniform circular motion",
  },
  {
    subjectCode: "PHY",
    chapterCode: "PHY-LOM",
    chapterName: "Laws of Motion",
    unitName: "Mechanics",
    topicCode: "T2",
    topicText: "Newton's laws of motion, friction, inertia, impulse and momentum",
  },
  {
    subjectCode: "CHE",
    chapterCode: "CHE-EQ",
    chapterName: "Equilibrium",
    unitName: "Physical Chemistry",
    topicCode: "T3",
    topicText:
      "Chemical equilibrium, Le Chatelier's principle, ionic equilibrium, pH, buffer solutions",
  },
  {
    subjectCode: "BIO",
    chapterCode: "BIO-PHO",
    chapterName: "Photosynthesis in Higher Plants",
    unitName: "Plant Physiology",
    topicCode: "T4",
    topicText: "Light reaction, Calvin cycle, C4 pathway, photorespiration, chlorophyll pigments",
  },
];

describe("syllabus classifier", () => {
  const engine = createEngine();
  const index = buildIndex(entries);

  it("classifies clear questions to the right chapter with explanations", () => {
    const r = engine.classify(
      index,
      "A ball is projected at 30 degrees. Find its horizontal range and time of flight.",
    );
    expect(r.status).toBe("classified");
    expect(r.candidates[0]?.chapterCode).toBe("PHY-KIN");
    expect(r.candidates[0]?.matchedTerms.length).toBeGreaterThan(0);
    expect(
      engine.classify(index, "Calculate the pH of a buffer solution").candidates[0]?.chapterCode,
    ).toBe("CHE-EQ");
    expect(
      engine.classify(index, "Where does the Calvin cycle occur in C4 plants?").candidates[0]
        ?.chapterCode,
    ).toBe("BIO-PHO");
  });

  it("abstains when there is no evidence", () => {
    expect(engine.classify(index, "Write a letter to your principal").status).toBe("abstained");
  });

  it("can restrict to a subject", () => {
    const r = engine.classify(index, "motion", { subjectCode: "CHE" });
    expect(r.candidates.every((c) => c.subjectCode === "CHE")).toBe(true);
  });
});

describe("difficulty", () => {
  it("gives a heuristic level with reasons", () => {
    const easy = estimateDifficulty({ type: "mcq_single", stem: "What is the SI unit of force?" });
    const hard = estimateDifficulty({
      type: "numerical",
      stem: "Projectile",
      solution: projectile,
    });
    expect(easy.level).toBe(1);
    expect(hard.level).toBeGreaterThan(easy.level);
    expect(hard.reasons.length).toBeGreaterThan(0);
  });

  it("calibrates item difficulty from responses (Rasch)", () => {
    const responses = [];
    for (let p = 0; p < 30; p++) {
      responses.push({ personId: `p${p}`, itemId: "easy", correct: p % 10 !== 0 });
      responses.push({ personId: `p${p}`, itemId: "hard", correct: p % 5 === 0 });
    }
    const fit = calibrate(responses);
    const easy = fit.items.get("easy")!.b;
    const hard = fit.items.get("hard")!.b;
    expect(hard).toBeGreaterThan(easy);
    expect(levelFromLogit(hard)).toBeGreaterThan(levelFromLogit(easy));
  });
});


describe("subject-first classification", () => {
  const entries = [
    {
      subjectCode: "physics",
      chapterCode: "p1",
      chapterName: "Laws of Motion",
      unitName: "Mechanics",
      topicCode: "p1-t1",
      topicText: "Newton's laws, force, momentum, friction",
    },
    {
      subjectCode: "physics",
      chapterCode: "p2",
      chapterName: "Current Electricity",
      unitName: "Electricity",
      topicCode: "p2-t1",
      topicText: "Ohm's law, resistance, potential difference",
    },
    {
      subjectCode: "chemistry",
      chapterCode: "c1",
      chapterName: "Redox Reactions",
      unitName: "Physical",
      topicCode: "c1-t1",
      topicText: "oxidation number, balancing redox reactions",
    },
    {
      subjectCode: "biology",
      chapterCode: "b1",
      chapterName: "Body Fluids and Circulation",
      unitName: "Physiology",
      topicCode: "b1-t1",
      topicText: "blood, heart, circulation, blood pressure",
    },
  ];
  const index = _bi(entries);
  it("abstains on text with no syllabus evidence", () => {
    expect(classifySubject(index, "banana smoothie recipe").status).toBe("abstained");
  });
  it("uses units as subject evidence", () => {
    const r = classifySubject(
      index,
      "A force of 10 N acts on a body; find the friction and momentum change.",
    );
    expect(r.candidates[0]?.subjectCode).toBe("physics");
  });
  it("picks the chapter inside the chosen subject", () => {
    const r = classifyHierarchical(
      index,
      "Balance the redox reaction and find the oxidation number of Mn in KMnO4.",
    );
    expect(r.subject.candidates[0]?.subjectCode).toBe("chemistry");
    expect(r.candidates[0]?.chapterCode).toBe("c1");
  });
});
