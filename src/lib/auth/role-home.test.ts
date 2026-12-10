import { describe, expect, it } from "vitest";
import { isOwnerPath, postSignInPath } from "./role-home";

describe("postSignInPath", () => {
  it("sends staff to the owner console by default", () => {
    expect(postSignInPath(undefined, true)).toBe("/owner");
    expect(postSignInPath("/dashboard", true)).toBe("/owner");
  });

  it("keeps a requested owner page for staff", () => {
    expect(postSignInPath("/owner/students?q=a", true)).toBe("/owner/students?q=a");
  });

  it("never sends a student to the owner console", () => {
    expect(postSignInPath("/owner", false)).toBe("/dashboard");
    expect(postSignInPath("/owner/admins", false)).toBe("/dashboard");
  });

  it("keeps a student's requested page", () => {
    expect(postSignInPath("/practice/x", false)).toBe("/practice/x");
    expect(postSignInPath(null, false)).toBe("/dashboard");
  });

  it("rejects open redirects for both", () => {
    expect(postSignInPath("//evil.example", false)).toBe("/dashboard");
    expect(postSignInPath("https://evil.example/owner", true)).toBe("/owner");
  });
});

describe("isOwnerPath", () => {
  it.each(["/owner", "/owner/", "/owner/students", "/owner?x=1"])("matches %s", (p) => {
    expect(isOwnerPath(p)).toBe(true);
  });
  it.each(["/", "/owners", "/ownerx", "/dashboard"])("does not match %s", (p) => {
    expect(isOwnerPath(p)).toBe(false);
  });
});
