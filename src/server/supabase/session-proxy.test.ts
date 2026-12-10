import { describe, expect, it } from "vitest";
import { hadSessionCookie, isProtectedPath } from "./session-proxy";

describe("isProtectedPath", () => {
  it.each([
    "/dashboard",
    "/dashboard/",
    "/dashboard/settings",
    "/owner",
    "/owner/students",
    "/settings",
    "/learn/x",
    "/tests",
  ])("protects %s", (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each(["/", "/login", "/auth/callback", "/dashboards", "/dashboard-public", "/owners", "/curriculum"])("leaves %s public", (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });
});

describe("hadSessionCookie", () => {
  it("recognises whole and chunked Supabase auth cookies", () => {
    expect(hadSessionCookie(["sb-127-auth-token"])).toBe(true);
    expect(hadSessionCookie(["x", "sb-abcdef-auth-token.0"])).toBe(true);
  });
  it("ignores other cookies", () => {
    expect(hadSessionCookie(["eie_theme", "sb-127-auth-token-code-verifier"])).toBe(false);
  });
});
