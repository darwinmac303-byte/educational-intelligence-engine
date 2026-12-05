import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireStaff } from "@/server/authz";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getAdminExamTracks, getKnowledgeCoverage, getOverview, listAuditLog } from "./index";

describe.skipIf(!integrationEnabled)("control-centre reads against local Supabase", () => {
  let owner: TestUser;
  let support: TestUser;
  let student: TestUser;
  beforeAll(async () => {
    owner = await createSignedInUser("PF2 Owner");
    support = await createSignedInUser("PF2 Support");
    student = await createSignedInUser("PF2 Student");
    await grantRole(owner.id, "super_admin");
    await grantRole(support.id, "support");
  });
  afterAll(async () => {
    for (const u of [owner, support, student]) await deleteUser(u.id);
  });

  it("gives the owner every view, with synthetic accounts counted apart", async () => {
    const overview = await getOverview(owner.client);
    if (!overview.ok) throw new Error(overview.error.message);
    expect(overview.value.accounts.synthetic_students).toBeGreaterThanOrEqual(1);
    const real = overview.value.accounts.real_students;
    expect(real === null || real === 0 || real >= 5).toBe(true);

    const tracks = await getAdminExamTracks(owner.client);
    if (!tracks.ok) throw new Error(tracks.error.message);
    expect(tracks.value.map((t) => t.code)).toEqual(
      expect.arrayContaining(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]),
    );

    const kl = await getKnowledgeCoverage(owner.client);
    expect(kl.ok).toBe(true);

    const audit = await listAuditLog(owner.client, {});
    if (!audit.ok) throw new Error(audit.error.message);
    expect(audit.value.entries.length).toBeGreaterThan(0);
  });

  it("refuses views outside a role's permissions", async () => {
    expect((await getOverview(support.client)).ok).toBe(false);
    expect((await listAuditLog(support.client, {})).ok).toBe(false);
    const studentTracks = await getAdminExamTracks(student.client);
    expect(studentTracks.ok ? "ok" : studentTracks.error.code).toBe("forbidden");
    const guard = await requireStaff(student.client, "admin.access");
    expect(guard.ok ? "ok" : guard.error.code).toBe("forbidden");
  });

  it("rejects a malformed audit filter before calling the database", async () => {
    const r = await listAuditLog(owner.client, { entity: "x'; drop table" });
    expect(r.ok ? "ok" : r.error.code).toBe("invalid_input");
  });
});
