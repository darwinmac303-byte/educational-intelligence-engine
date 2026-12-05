import { describe, expect, it } from "vitest";
import { isActive } from "./nav";

describe("isActive", () => {
  const item = { href: "/admin/questions", label: "Questions", icon: "list" } as const;
  it("matches the item and its children", () => {
    expect(isActive("/admin/questions", item)).toBe(true);
    expect(isActive("/admin/questions/abc", item)).toBe(true);
  });
  it("does not match a sibling that shares a prefix", () => {
    expect(isActive("/admin/questions-archive", item)).toBe(false);
  });
  it("matches section roots exactly when asked", () => {
    const root = { href: "/admin", label: "Overview", icon: "home", exact: true } as const;
    expect(isActive("/admin", root)).toBe(true);
    expect(isActive("/admin/audit", root)).toBe(false);
  });
});
