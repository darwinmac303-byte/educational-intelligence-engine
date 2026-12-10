import { describe, expect, it } from "vitest";
import { isActive } from "./nav";

describe("isActive", () => {
  const item = { href: "/owner/questions", label: "Questions", icon: "list" } as const;
  it("matches the item and its children", () => {
    expect(isActive("/owner/questions", item)).toBe(true);
    expect(isActive("/owner/questions/abc", item)).toBe(true);
  });
  it("does not match a sibling that shares a prefix", () => {
    expect(isActive("/owner/questions-archive", item)).toBe(false);
  });
  it("matches section roots exactly when asked", () => {
    const root = { href: "/owner", label: "Overview", icon: "home", exact: true } as const;
    expect(isActive("/owner", root)).toBe(true);
    expect(isActive("/owner/audit", root)).toBe(false);
  });
});
