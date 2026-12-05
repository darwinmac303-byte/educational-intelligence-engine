import { describe, expect, it } from "vitest";
import { permissionsFor } from "@/server/authz/permissions";
import { adminNavFor } from "./admin-nav";

const hrefs = (roles: Parameters<typeof permissionsFor>[0]) =>
  adminNavFor(permissionsFor(roles)).flatMap((g) => g.items.map((i) => i.href));

describe("admin navigation", () => {
  it("is empty for a student", () => {
    expect(hrefs(["student"])).toEqual([]);
  });
  it("shows the owner every module", () => {
    expect(hrefs(["super_admin"])).toContain("/admin/settings");
    expect(hrefs(["super_admin"])).toContain("/admin/students");
  });
  it("shows students only to roles holding a student permission, and no audit log to support", () => {
    expect(hrefs(["analyst"])).toContain("/admin/students"); // aggregates only (students.read_summary)
    expect(hrefs(["contributor"])).not.toContain("/admin/students");
    expect(hrefs(["reviewer"])).not.toContain("/admin/students");
    expect(hrefs(["support"])).not.toContain("/admin/audit");
  });
});
