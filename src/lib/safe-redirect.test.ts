import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard/settings?tab=profile#top", "/dashboard/settings?tab=profile#top"],
    ["/", "/"],
  ])("keeps same-origin path %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    [null],
    [undefined],
    [""],
    ["dashboard"],
    ["https://evil.example/phish"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["\\\\evil.example"],
    ["/dash\nboard"],
    ["javascript:alert(1)"],
    ["/" + "a".repeat(600)],
    ["/.//evil.example"],
    ["/a/..//evil.example"],
    ["/%2e//evil.example"],
  ])("falls back to /dashboard for %j", (input) => {
    expect(safeRedirectPath(input)).toBe("/dashboard");
  });
});
