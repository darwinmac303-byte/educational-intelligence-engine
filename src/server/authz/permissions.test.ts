import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES, permissionsFor } from "./permissions";

/** Parse the CASE block of private.role_permissions() from the migration. */
function sqlMapping(): Record<string, string[]> {
  const sql = readFileSync(
    path.resolve(__dirname, "../../../supabase/migrations/20261205100100_admin_access.sql"),
    "utf8",
  );
  const block = sql.split("-- BEGIN ROLE PERMISSIONS")[1]?.split("-- END ROLE PERMISSIONS")[0];
  if (!block) throw new Error("role permission block not found");
  const out: Record<string, string[]> = {};
  for (const m of block.matchAll(/when '([a-z_]+)' then array\[([^\]]*)\]/g)) {
    out[m[1] as string] = [...(m[2] ?? "").matchAll(/'([a-z_.]+)'/g)].map((x) => x[1] as string);
  }
  return out;
}

describe("role permissions", () => {
  it("match the SQL mapping exactly", () => {
    const sql = sqlMapping();
    expect(Object.keys(sql).sort()).toEqual([...ROLES].sort());
    for (const role of ROLES) {
      expect([...(sql[role] ?? [])].sort(), role).toEqual([...ROLE_PERMISSIONS[role]].sort());
    }
  });

  it("give students nothing and the owner everything", () => {
    expect(permissionsFor(["student"]).size).toBe(0);
    expect(permissionsFor(["super_admin"]).size).toBe(PERMISSIONS.length);
  });

  it("keep exams.configure and roles.manage with super_admin alone", () => {
    for (const role of ROLES.filter((r) => r !== "super_admin")) {
      expect(ROLE_PERMISSIONS[role]).not.toContain("exams.configure");
      expect(ROLE_PERMISSIONS[role]).not.toContain("roles.manage");
    }
  });

  it("never let analyst or reviewers see an individual student", () => {
    for (const role of ["analyst", "reviewer", "senior_reviewer", "contributor"] as const) {
      expect(ROLE_PERMISSIONS[role]).not.toContain("students.read_detail");
    }
  });

  it("require admin.access for every staff role", () => {
    for (const role of ROLES.filter((r) => r !== "student")) {
      expect(ROLE_PERMISSIONS[role]).toContain("admin.access");
    }
  });
});
