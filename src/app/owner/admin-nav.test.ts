import { describe, expect, it } from "vitest";
import { permissionsFor } from "@/server/authz/permissions";
import { adminNavFor } from "./admin-nav";

const hrefs = (roles: Parameters<typeof permissionsFor>[0]) =>
  adminNavFor(permissionsFor(roles)).flatMap((g) => g.items.map((i) => i.href));

describe("owner console navigation", () => {
  it("is empty for a student", () => {
    expect(hrefs(["student"])).toEqual([]);
  });
  it("shows the owner every module", () => {
    expect(hrefs(["super_admin"])).toContain("/owner/settings");
    expect(hrefs(["super_admin"])).toContain("/owner/students");
    expect(hrefs(["super_admin"])).toContain("/owner/admins");
    expect(hrefs(["super_admin"])).toContain("/owner/curriculum");
  });
  it("keeps administrator management and settings with the owner", () => {
    for (const role of [
      "content_admin",
      "support",
      "analyst",
      "rights_manager",
      "reviewer",
    ] as const) {
      expect(hrefs([role])).not.toContain("/owner/admins");
      expect(hrefs([role])).not.toContain("/owner/settings");
    }
  });
  it("shows students only to roles holding a student permission, and no audit log to support", () => {
    expect(hrefs(["support"])).toContain("/owner/students");
    expect(hrefs(["analyst"])).not.toContain("/owner/students"); // aggregates only, never individuals
    expect(hrefs(["contributor"])).not.toContain("/owner/students");
    expect(hrefs(["reviewer"])).not.toContain("/owner/students");
    expect(hrefs(["support"])).not.toContain("/owner/audit");
  });
});
