import { describe, expect, it } from "vitest";
import { loadKnowledge } from "../../knowledge/load";
import { buildIndex, type SyllabusEntry } from "../classify";
import { classifyQuestion } from "../question-classifier";
import { classifyWithEngine, SOLUTION_EVIDENCE_WEIGHT } from "./classify-solved";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb = { ...loaded.base, version: loaded.version };

const E = (
  subjectCode: string,
  chapterCode: string,
  chapterName: string,
  topicText: string,
): SyllabusEntry => ({
  subjectCode,
  chapterCode,
  chapterName,
  unitName: "",
  topicCode: null,
  topicText,
});
const cbse = buildIndex([
  E("physics", "cbse-phy-11-c02", "Motion in a Straight Line", "uniformly accelerated motion"),
  E("physics", "cbse-phy-11-c03", "Motion in a Plane", "projectile motion, circular motion"),
  E("physics", "cbse-phy-11-c04", "Laws of Motion", "Newton's laws"),
  E("physics", "cbse-phy-11-c05", "Work, Energy and Power", "kinetic energy"),
  E("chemistry", "cbse-che-11-u01-c1", "Some Basic Concepts of Chemistry", "mole concept"),
  E("chemistry", "cbse-che-11-u02-c1", "Structure of Atom", "atomic models"),
]);

describe("EIE-02 v4: classifier with solution feedback", () => {
  it("adds the verified solution's formula concepts as evidence", () => {
    const stem =
      "A bus starting from rest attains an acceleration of 1.5 m/s^2. Find the distance it covers in 10 s.";
    const r = classifyWithEngine(cbse, "CBSE", stem, kb);
    expect(r.solution?.concepts).toContain("phy.kinematics_1d");
    const ev = r.classification.concepts.find((c) => c.id === "phy.kinematics_1d");
    expect(ev?.evidence.some((e) => e.startsWith("solution uses "))).toBe(true);
    expect(r.classification.candidates[0]?.chapterCode).toBe("cbse-phy-11-c02");
    // Evidence grows by exactly the hand-set weight.
    const v3 = classifyQuestion(cbse, "CBSE", stem).concepts.find(
      (c) => c.id === "phy.kinematics_1d",
    );
    expect(ev!.score).toBeCloseTo((v3?.score ?? 0) + SOLUTION_EVIDENCE_WEIGHT, 6);
  });

  it("adds nothing when the question is not solved and verified", () => {
    const stem = "Explain the photoelectric effect in your own words.";
    const r = classifyWithEngine(cbse, "CBSE", stem, kb);
    expect(r.solution).toBeUndefined();
    expect(r.classification).toEqual(classifyQuestion(cbse, "CBSE", stem));
  });

  it("tags sub-concepts only under a concept the chosen chapter teaches", () => {
    const r = classifyWithEngine(
      cbse,
      "CBSE",
      "How many moles are present in 36 g of water? Take molar mass 18 g/mol.",
      kb,
    );
    expect(r.classification.candidates[0]?.chapterCode).toBe("cbse-che-11-u01-c1");
    expect(r.topics).toContain("che.mole.molar_mass");
    for (const t of r.topics) expect(t.startsWith("che.mole.")).toBe(true);
  });

  it("reports prerequisites from the concept graph", () => {
    const r = classifyWithEngine(
      cbse,
      "CBSE",
      "A ball is projected at 20 m/s at 30° above the horizontal. Find the range. Take g = 10 m/s^2.",
      kb,
    );
    expect(r.classification.candidates[0]?.chapterCode).toBe("cbse-phy-11-c03");
    expect(r.prerequisites).toContain("phy.vectors_phy");
    expect(r.prerequisites).not.toContain("phy.projectile");
  });
});
