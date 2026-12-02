import { describe, expect, it } from "vitest";
import { checkOptionConsistency } from "./consistency";
import { verifyAnswer } from "./verify";

describe("checkOptionConsistency", () => {
  const opts = ["2 m/s", "4 m/s", "6 m/s", "8 m/s"];
  it("verifies the option that matches the computed value, in any unit", () => {
    expect(checkOptionConsistency(opts, "B", "4 m/s")).toBe("verified");
    expect(checkOptionConsistency(opts, "b", "14.4 km/h")).toBe("verified");
  });
  it("flags a choice that disagrees with the computed value", () => {
    expect(checkOptionConsistency(opts, "A", "4 m/s")).toBe("mismatch");
    expect(checkOptionConsistency(opts, "A", "5 m/s")).toBe("mismatch");
  });
  it("refuses to judge unreadable options, a missing value or a dimensional clash", () => {
    expect(checkOptionConsistency(["fast", "4 m/s"], "B", "4 m/s")).toBe("not_checkable");
    expect(checkOptionConsistency(opts, "B", null)).toBe("not_checkable");
    expect(checkOptionConsistency(opts, "B", "4 kg")).toBe("not_checkable");
    expect(checkOptionConsistency(["4 m/s", "4 m/s"], "A", "4 m/s")).toBe("not_checkable");
  });
});

describe("verifyAnswer requireUnit", () => {
  const key = { type: "numerical", value: 12, unit: "m/s" } as const;
  it("reads a bare number in the key's unit only in student mode", () => {
    expect(verifyAnswer(key, { type: "text", text: "12" }).status).toBe("correct");
    expect(verifyAnswer(key, { type: "text", text: "12" }, { requireUnit: true }).status).toBe(
      "not_checkable",
    );
    expect(
      verifyAnswer(key, { type: "text", text: "43.2 km/h" }, { requireUnit: true }).status,
    ).toBe("correct");
  });
});
