import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  detectFormat,
  detectTarget,
  extractQuantities,
  MAX_STEM_LENGTH,
  toSI,
  understand,
  UnderstandingInputError,
  UNDERSTANDING_RELEASE_GATE,
} from "./understand";
import {
  aggregate,
  matchQuantities,
  parseSetSchema,
  quantitiesMatch,
  sameUnit,
  scoreItem,
} from "./score";

const q = (s: string) => extractQuantities(s).map((x) => [x.value, x.unit]);

describe("detectFormat", () => {
  it("recognises the structured formats", () => {
    expect(detectFormat("Assertion (A): x. Reason (R): y.").type).toBe("assertion_reason");
    expect(detectFormat("Match List-I with List-II.").type).toBe("match_columns");
    expect(detectFormat("Which is correct?", { A: "1", B: "2" }).type).toBe("mcq_single");
    expect(detectFormat("Which of the following is/are correct?", { A: "1", B: "2" }).type).toBe(
      "mcq_multi",
    );
    expect(detectFormat("Which gas? (a) N2 (b) O2 (c) Ar (d) He").type).toBe("mcq_single");
  });

  it("separates integer, numerical, expression and subjective", () => {
    expect(detectFormat("Give the answer to the nearest integer. Find x.").type).toBe("integer");
    expect(detectFormat("Here n can be any positive integer. Find the coefficient.").type).toBe(
      "numerical",
    );
    expect(detectFormat("The value of k is a non-negative integer. Find k.").type).toBe("integer");
    expect(detectFormat("Find the speed after 2 s.").type).toBe("numerical");
    expect(detectFormat("Differentiate x^2 sin x with respect to x.").type).toBe("expression");
    expect(detectFormat("Explain why ice floats on water.").type).toBe("subjective");
  });
});

describe("extractQuantities", () => {
  it("reads values with units, symbols, powers of ten and Celsius", () => {
    expect(q("A ball is thrown at 20 m/s at 30° (g = 9.8 m/s²).")).toEqual([
      [20, "m/s"],
      [30, "deg"],
      [9.8, "m/s^2"],
    ]);
    const [h] = q("h = 6.6 × 10⁻³⁴ J s");
    expect(h?.[1]).toBe("J*s");
    expect(Number(h?.[0]) / 6.6e-34).toBeCloseTo(1, 12);
    expect(q("at 27 °C and 2.5e-3 s^-1")).toEqual([
      [27, "degC"],
      [2.5e-3, "s^-1"],
    ]);
    expect(q("a half-life of 10 days")).toEqual([[10, "day"]]);
    expect(q("a current of 5 A in a field")).toEqual([[5, "A"]]);
    expect(q("ΔS = -199 J/(mol K). Above")).toEqual([[-199, "J/(mol*K)"]]);
  });

  it("excludes formulas, labels, years, expressions and answer templates", () => {
    expect(q("4.9 g of H2SO4 in 250 mL")).toEqual([
      [4.9, "g"],
      [250, "mL"],
    ]);
    expect(q("Solve x^2 - 5x + 6 = 0.")).toEqual([]);
    expect(q("Statement II is true. In 2024 the List-I")).toEqual([]);
    expect(q("The energy is x × 10⁻³ J. Find x.")).toEqual([]);
  });

  it("keeps data next to 'in' phrases and skips only target-unit phrases", () => {
    expect(q("The speed of sound in air is 340 m/s.")).toEqual([[340, "m/s"]]);
    expect(q("in a 1 L flask")).toEqual([[1, "L"]]);
    expect(q("The range (in m) is")).toEqual([]);
  });

  it("reads dioptres only for lenses", () => {
    expect(q("A lens of power +2.5 D")).toEqual([[2.5, "m^-1"]]);
    expect(q("Grade 2.5 D")).toEqual([[2.5, "1"]]);
  });
});

describe("review fixes (eie-01/2)", () => {
  it("reads ranges, Indian digit grouping and per-unit styles", () => {
    expect(q("a range of 20-30 °C")).toEqual([
      [20, "degC"],
      [30, "degC"],
    ]);
    expect(q("a prize of Rs 1,50,000 and 1,500,000 people")).toEqual([
      [150000, "1"],
      [1500000, "1"],
    ]);
    expect(q("moves at 2 m s-1")).toEqual([[2, "m*s^-1"]]);
    const [c] = extractQuantities("specific heat 4.18 J g⁻¹ °C⁻¹");
    expect(c?.unit).toBe("J*g^-1*K^-1");
  });

  it("handles Celsius readings, Celsius changes and Fahrenheit", () => {
    expect(q("at 27 ℃")).toEqual([[27, "degC"]]);
    expect(q("the temperature rises by 20 °C")).toEqual([[20, "K"]]);
    expect(q("ΔT = 15 °C")).toEqual([[15, "K"]]);
    expect(q("surrounded by 25 °C air")).toEqual([[25, "degC"]]);
    expect(q("a 12 V-1 battery")).toEqual([[12, "1"]]);
    expect(q("a fever of 98.6 °F")).toEqual([]);
    expect(toSI(27, "degC")?.si).toBeCloseTo(300.15);
    expect(toSI(5, "%")?.si).toBeCloseTo(0.05);
    expect(toSI(1, "not-a-unit")).toBeUndefined();
  });

  it("dev batch 2: ranges share a unit, per-time counts, species and matrix orders", () => {
    expect(q("between 18-32 °C")).toEqual([
      [18, "degC"],
      [32, "degC"],
    ]);
    expect(q("72 beats per minute")).toEqual([[72, "1/min"]]);
    expect(q("For 2A → B the rate")).toEqual([]);
    expect(q("a 3 × 3 matrix with det(2A)")).toEqual([
      [3, "1"],
      [3, "1"],
    ]);
    expect(q("Consider 2A(g) → B(g)")).toEqual([]);
    expect(q("vapour pressure (at 298K) is 23.8 mm")).toEqual([
      [298, "K"],
      [23.8, "mm"],
    ]);
    expect(q("a current (2A) flows")).toEqual([[2, "A"]]);
    expect(q("A → B: 300K")).toEqual([[300, "K"]]);
    expect(q("currents 2A + 3A flow")).toEqual([
      [2, "A"],
      [3, "A"],
    ]);
    expect(q("a current of 5 A, and 2 A.")).toEqual([
      [5, "A"],
      [2, "A"],
    ]);
    expect(detectFormat("Which is (are) TRUE?", { A: "x", B: "y" }).type).toBe("mcq_multi");
    expect(detectFormat("Match the following.", { A: "P-1", B: "P-2" }).type).toBe("match_columns");
    expect(
      detectFormat("Which element would match the following data?", { A: "x", B: "y" }).type,
    ).toBe("mcq_single");
    expect(detectFormat("  Match the following.", { A: "P-1", B: "P-2" }).type).toBe(
      "match_columns",
    );
    expect(detectFormat("1) Match the following", { A: "P-1", B: "P-2" }).type).toBe(
      "match_columns",
    );
  });

  it("does not take 'find x' as a descriptive question", () => {
    expect(detectFormat("State the value of x if 2x = 6. Find x.").type).toBe("numerical");
  });

  it("refuses over-long stems quickly", () => {
    const long = "find " + "in ".repeat(MAX_STEM_LENGTH);
    expect(() => understand(long)).toThrow(UnderstandingInputError);
    const t0 = performance.now();
    detectTarget("find " + "in ".repeat(2600) + "!", "numerical");
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("detectTarget", () => {
  it("finds the asked unit even when constants follow", () => {
    const stem = "The force, in newton, is ______. (k = 9 × 10^9 N m² C⁻²)";
    expect(detectTarget(stem, "numerical")).toMatchObject({ kind: "numeric", unit: "N" });
  });

  it("maps formats to kinds", () => {
    expect(detectTarget("Prove that x.", "subjective").kind).toBe("proof");
    expect(detectTarget("Define work.", "subjective").kind).toBe("fact");
    expect(detectTarget("Which?", "mcq_single").kind).toBe("choice");
  });
});

describe("understand", () => {
  it("ignores inline options when reading data", () => {
    const u = understand(
      "Light of 500 nm falls on a metal of work function 2.1 eV. The stopping potential is (a) 0.38 V (b) 1 V (c) 2 V (d) 3 V",
    );
    expect(u.format.type).toBe("mcq_single");
    expect(u.quantities.map((x) => x.value)).toEqual([500, 2.1]);
  });

  it("keeps the release gate unmet until a human-reviewed blind set says otherwise", () => {
    expect(UNDERSTANDING_RELEASE_GATE.met).toBe(false);
  });
});

describe("scoring", () => {
  it("matches quantities by SI value and dimension, one to one", () => {
    expect(quantitiesMatch({ value: 2, unit: "uF" }, { value: 2, unit: "μF" })).toBe(true);
    expect(quantitiesMatch({ value: 27, unit: "degC" }, { value: 27, unit: "degC" })).toBe(true);
    expect(quantitiesMatch({ value: 1, unit: "m" }, { value: 1, unit: "s" })).toBe(false);
    expect(
      matchQuantities(
        [{ value: 60, unit: "degC" }],
        [
          { value: 60, unit: "degC" },
          { value: 60, unit: "degC" },
        ],
      ),
    ).toBe(1);
    expect(sameUnit("m/s^2", "m*s^-2")).toBe(true);
    expect(sameUnit("kJ", "J")).toBe(false);
  });

  it("computes P/R/F1 and handles items with no quantities", () => {
    const a = aggregate([
      {
        id: "a",
        track: "CBSE",
        formatOk: true,
        predictedFormat: "numerical",
        tp: 1,
        gold: 2,
        predicted: 1,
        targetKindOk: true,
        targetUnitOk: true,
      },
      {
        id: "b",
        track: "CBSE",
        formatOk: false,
        predictedFormat: "numerical",
        tp: 0,
        gold: 0,
        predicted: 0,
        targetKindOk: true,
        targetUnitOk: false,
      },
    ]);
    expect(a).toMatchObject({
      n: 2,
      formatAccuracy: 0.5,
      quantityPrecision: 1,
      quantityRecall: 0.5,
    });
    expect(a.quantityF1).toBeCloseTo(2 / 3);
    expect(aggregate([]).quantityF1).toBeNull();
  });

  it("refuses gold units that cannot be scored", () => {
    const item = {
      id: "x",
      track: "CBSE",
      stem: "s",
      format: "numerical",
      target: { kind: "numeric" },
    };
    expect(
      parseSetSchema.safeParse({
        set: "t",
        written_by: "t",
        written_on: "t",
        items: [{ ...item, quantities: [{ value: 1, unit: "m/sec" }] }],
      }).success,
    ).toBe(false);
    expect(
      parseSetSchema.safeParse({
        set: "t",
        written_by: "t",
        written_on: "t",
        items: [{ ...item, quantities: [{ value: 1, unit: "degC" }] }],
      }).success,
    ).toBe(true);
  });

  it("validates the development set and scores it", () => {
    const set = parseSetSchema.parse(
      parse(readFileSync("eval/engine/understanding-dev.yaml", "utf8")),
    );
    const tracks = new Set(set.items.map((i) => i.track));
    expect(tracks.size).toBe(4);
    const scores = set.items.map((i) => scoreItem(i, understand(i.stem, i.options)));
    // A regression guard on the tuning set, not a release-gate measurement.
    // Floor at the recorded dev result (eval/engine/results/understanding-dev-*.json).
    expect(aggregate(scores).formatAccuracy).toBeGreaterThanOrEqual(1);
    expect(aggregate(scores).quantityF1).toBeGreaterThanOrEqual(0.997);
  });
});
