import { describe, expect, it } from "vitest";
import { shownCount, statusLabel } from "./format";

describe("admin formatting", () => {
  it("never prints a suppressed count as a number", () => {
    expect(shownCount(null)).toBe("Fewer than 5");
    expect(shownCount(0)).toBe("0");
    expect(shownCount(12345)).toBe("12,345");
  });
  it("labels status words", () => {
    expect(statusLabel("agent_prechecked")).toBe("Agent prechecked");
  });
});
