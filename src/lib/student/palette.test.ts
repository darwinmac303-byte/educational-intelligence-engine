import { describe, expect, it } from "vitest";
import {
  PALETTE_META,
  PALETTE_STATES,
  answeredCount,
  countStates,
  stateFromDraft,
  stateFromStatus,
  statusFor,
} from "./palette";

describe("palette states", () => {
  it("derives the five states from stored statuses", () => {
    expect(stateFromStatus(null)).toBe("not_visited");
    expect(stateFromStatus("visited")).toBe("not_answered");
    expect(stateFromStatus("answered")).toBe("answered");
    expect(stateFromStatus("marked")).toBe("marked");
    expect(stateFromStatus("answered_marked")).toBe("answered_marked");
    expect(stateFromStatus("something-else")).toBe("not_visited");
  });

  it("agrees with the status a save sends", () => {
    for (const answered of [true, false])
      for (const marked of [true, false])
        expect(stateFromStatus(statusFor(answered, marked))).toBe(
          stateFromDraft({ visited: true, answered, marked }),
        );
  });

  it("clearing a response leaves the question visited but not answered", () => {
    expect(stateFromStatus(statusFor(false, false))).toBe("not_answered");
  });

  it("counts every state and the scored answers", () => {
    const counts = countStates([
      "answered",
      "answered_marked",
      "marked",
      "not_visited",
      "answered",
    ]);
    expect(counts).toEqual({
      not_visited: 1,
      not_answered: 0,
      answered: 2,
      marked: 1,
      answered_marked: 1,
    });
    expect(answeredCount(counts)).toBe(3);
  });

  it("gives every state a label and a distinct shape", () => {
    const shapes = new Set(PALETTE_STATES.map((s) => PALETTE_META[s].shape));
    expect(shapes.size).toBe(PALETTE_STATES.length);
    for (const s of PALETTE_STATES) expect(PALETTE_META[s].label.length).toBeGreaterThan(0);
  });
});
