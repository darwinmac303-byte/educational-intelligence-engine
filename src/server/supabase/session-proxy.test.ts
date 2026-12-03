import { describe, expect, it } from "vitest";
import { isProtectedPath } from "./session-proxy";

describe("isProtectedPath", () => {
  it.each(["/dashboard", "/dashboard/", "/dashboard/settings"])("protects %s", (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each(["/", "/login", "/auth/callback", "/dashboards", "/dashboard-public"])("leaves %s public", (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });
});
