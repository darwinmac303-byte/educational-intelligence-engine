import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIndex, type SyllabusEntry } from "./classify";
import { CONCEPT_CARDS } from "./concepts/cards";
import { extractConcepts } from "./concepts/features";
import { CONCEPT_BY_ID, CONCEPTS } from "./concepts/library";
import { CLASSIFIER_RELEASE_GATE, classifyQuestion } from "./question-classifier";

/** Chapter codes per track from the generated curriculum seed. */
function seedChapters(): Record<string, string[]> {
  const sql = readFileSync("supabase/seed/curriculum.sql", "utf8");
  const codes = [...sql.matchAll(/\('\w+', '((?:cbse|jm|neet)-[a-z]+-[\w-]+)', '/g)].map(
    (m) => m[1]!,
  );
  const uniq = [...new Set(codes)];
  return {
    CBSE: uniq.filter((c) => c.startsWith("cbse-")),
    JEE_MAIN: uniq.filter((c) => c.startsWith("jm-")),
    NEET_UG: uniq.filter((c) => c.startsWith("neet-")),
  };
}

describe("concept library and cards", () => {
  it("has unique concept ids", () => {
    expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
  });

  it("gives every syllabus chapter exactly one card, and no card without a chapter", () => {
    const seed = seedChapters();
    expect(seed.CBSE).toHaveLength(105);
    expect(seed.JEE_MAIN).toHaveLength(54);
    expect(seed.NEET_UG).toHaveLength(50);
    for (const t of ["CBSE", "JEE_MAIN", "NEET_UG"] as const) {
      expect(Object.keys(CONCEPT_CARDS[t]).sort()).toEqual([...seed[t]!].sort());
    }
  });

  it("only references real concepts of the chapter's own subject", () => {
    const prefix = { phy: "physics", che: "chemistry", mat: "mathematics", bio: "biology" };
    for (const cards of Object.values(CONCEPT_CARDS)) {
      for (const [chapter, ids] of Object.entries(cards)) {
        expect(ids.length).toBeGreaterThan(0);
        const subject = prefix[chapter.split("-")[1] as keyof typeof prefix];
        for (const id of ids) {
          expect(CONCEPT_BY_ID.get(id), `${chapter} -> ${id}`).toBeDefined();
          expect(CONCEPT_BY_ID.get(id)?.subject).toBe(subject);
        }
      }
    }
  });

  it("records explicit not-taught decisions per track", () => {
    const taught = (t: keyof typeof CONCEPT_CARDS, id: string) =>
      Object.values(CONCEPT_CARDS[t]).some((ids) => ids.includes(id));
    expect(taught("CBSE", "che.p_block")).toBe(false);
    expect(taught("JEE_MAIN", "che.p_block")).toBe(true);
    expect(taught("JEE_MAIN", "mat.lpp")).toBe(false);
    expect(taught("CBSE", "mat.lpp")).toBe(true);
    expect(taught("CBSE", "phy.logic_gates")).toBe(false);
    expect(taught("NEET_UG", "phy.logic_gates")).toBe(true);
  });
});

describe("concept features", () => {
  it("reads quantities through the unit parser", () => {
    const ids = (t: string) => extractConcepts(t).map((c) => c.id);
    expect(ids("A 4 μF element is charged to 50 V")).toContain("phy.potential_capacitance");
    expect(ids("Two 6 Ω elements in parallel")).toContain("phy.current_electricity");
    expect(ids("k = 0.0693 min^-1")).toContain("che.kinetics");
    expect(ids("ΔH = −40 kJ/mol at 300 K")).toContain("che.chem_thermo");
  });

  it("explains every point of score", () => {
    for (const c of extractConcepts("Find the escape velocity of a satellite in orbit")) {
      expect(c.evidence.length).toBeGreaterThan(0);
    }
  });
});

// A tiny two-track syllabus: physics + mathematics only (no chemistry/biology).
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
const jm = buildIndex([
  E("physics", "jm-phy-u02-c1", "Kinematics", "projectile motion, relative velocity"),
  E("physics", "jm-phy-u12-c1", "Current Electricity", "Ohm's law, Kirchhoff's laws"),
  E("mathematics", "jm-mat-u04-c1", "Permutations and Combinations", "counting"),
  E("chemistry", "jm-che-u10-c1", "p- Block Elements", "group 13 to 18"),
]);
const neet = buildIndex([
  E("physics", "neet-phy-u02-c1", "Kinematics", "projectile motion"),
  E("biology", "neet-bio-u05-c1", "Human Physiology", "breathing, circulation"),
]);
const cbse = buildIndex([
  E("chemistry", "cbse-che-11-u04-c1", "Chemical Bonding", "VSEPR, hybridisation"),
  E("chemistry", "cbse-che-12-u05-c1", "Coordination Compounds", "Werner's theory"),
]);

describe("classifyQuestion", () => {
  it("places a clear question with concept evidence", () => {
    const r = classifyQuestion(
      jm,
      "JEE_MAIN",
      "A ball is projected at 30° above the horizontal at 20 m/s. Find its horizontal range.",
    );
    expect(r.status).toBe("classified");
    expect(r.candidates[0]?.chapterCode).toBe("jm-phy-u02-c1");
    expect(r.concepts[0]?.id).toBe("phy.projectile");
  });

  it("abstains when the subject is not taught in the track", () => {
    const r = classifyQuestion(
      neet,
      "NEET_UG",
      "In how many ways can the letters of the word APPLE be arranged? Use permutations.",
    );
    expect(r.status).toBe("abstained");
    expect(r.reason).toBe("subject_not_in_track");
  });

  it("abstains when the concept is not taught in the track", () => {
    const r = classifyQuestion(
      cbse,
      "CBSE",
      "Explain the inert pair effect in group 13 and the structure of diborane.",
    );
    expect(r.status).toBe("abstained");
    expect(r.reason).toBe("not_in_track");
  });

  it("says subject_not_in_track when a named subject is not in the track", () => {
    const r = classifyQuestion(neet, "NEET_UG", "Find the number of permutations.", {
      subjectCode: "mathematics",
    });
    expect(r.status).toBe("abstained");
    expect(r.reason).toBe("subject_not_in_track");
  });

  it("abstains on text with no science in it", () => {
    const r = classifyQuestion(
      jm,
      "JEE_MAIN",
      "Write a letter to your principal asking for leave.",
    );
    expect(r.status).toBe("abstained");
  });

  it("never classifies a track without cards from concepts alone", () => {
    const adv = buildIndex([E("physics", "adv-x", "Mechanics", "kinematics")]);
    const r = classifyQuestion(adv, "JEE_ADV", "Find the escape velocity from the planet.");
    expect(r.status).not.toBe("classified");
  });
});

describe("release gate", () => {
  it("stays closed: the classifier is a suggestion system until blind targets are met", () => {
    expect(CLASSIFIER_RELEASE_GATE.met).toBe(false);
    expect(CLASSIFIER_RELEASE_GATE.targets.chapterTop1).toBe(0.85);
  });
});
