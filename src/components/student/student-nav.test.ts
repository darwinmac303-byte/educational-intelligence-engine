import { describe, expect, it } from "vitest";
import { isFocusPath, PRIMARY_NAV, SECONDARY_NAV } from "./student-nav";

describe("student navigation", () => {
  it("has the five primary destinations in order", () => {
    expect(PRIMARY_NAV.map((i) => i.label)).toEqual([
      "Home",
      "Learn",
      "Practice",
      "Tests",
      "Progress",
    ]);
    expect(SECONDARY_NAV.map((i) => i.label)).toEqual(["Revise", "History", "Settings"]);
  });

  it("uses focus mode for runners and onboarding only", () => {
    expect(isFocusPath("/attempts/3f8c1b8e-1d2a-4c55-9a77-0d6c1f2e9b10")).toBe(true);
    expect(isFocusPath("/attempts/abc/result")).toBe(false);
    expect(isFocusPath("/attempts/abc/review")).toBe(false);
    expect(isFocusPath("/onboarding")).toBe(true);
    expect(isFocusPath("/dashboard")).toBe(false);
  });
});
