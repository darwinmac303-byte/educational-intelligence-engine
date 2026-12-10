import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMyAccess, getMyAccountStatus } from "@/server/authz";
import {
  anonClient,
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import {
  changeStaffRole,
  findAccount,
  getContentInventory,
  getCurriculum,
  getStudent,
  listStaff,
  listStudents,
  setFeatureFlag,
  setStudentStatus,
} from "./index";

// Owner console services against the local stack, with real signed-in
// sessions (the PostgREST + RLS path the app uses). Synthetic users only.
describe.skipIf(!integrationEnabled)("owner console against local Supabase", () => {
  let owner: TestUser;
  let admin: TestUser;
  let support: TestUser;
  let studentA: TestUser;
  let studentB: TestUser;

  beforeAll(async () => {
    owner = await createSignedInUser("OC Owner");
    admin = await createSignedInUser("OC Content Admin");
    support = await createSignedInUser("OC Support");
    studentA = await createSignedInUser("OC Student A");
    studentB = await createSignedInUser("OC Student B");
    await grantRole(owner.id, "super_admin");
    await grantRole(admin.id, "content_admin");
    await grantRole(support.id, "support");
  });
  afterAll(async () => {
    for (const u of [owner, admin, support, studentA, studentB]) await deleteUser(u.id);
  });

  const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);

  it("refuses every owner function to a student", async () => {
    const c = studentA.client;
    expect(code(await listStudents(c, { q: "", page: 1 }))).toBe("forbidden");
    expect(code(await getStudent(c, studentB.id))).toBe("forbidden");
    expect(
      code(await setStudentStatus(c, { userId: studentB.id, status: "suspended", reason: "nope" })),
    ).toBe("forbidden");
    expect(code(await listStaff(c))).toBe("forbidden");
    expect(code(await findAccount(c, { email: owner.email }))).toBe("forbidden");
    expect(
      code(await changeStaffRole(c, "grant", { userId: studentA.id, role: "content_admin" })),
    ).toBe("forbidden");
    expect(code(await setFeatureFlag(c, { key: "ads.enabled", enabled: "true" }))).toBe(
      "forbidden",
    );
    expect(code(await getCurriculum(c, "CBSE"))).toBe("forbidden");
    expect(code(await getContentInventory(c))).toBe("forbidden");
  });

  it("refuses the owner-only role escalation the schema would let through", async () => {
    // super_admin is not even a valid input for the service ...
    expect(
      code(await changeStaffRole(admin.client, "grant", { userId: admin.id, role: "super_admin" })),
    ).toBe("invalid_input");
    // ... and the database refuses it when called directly.
    const direct = await admin.client.rpc("admin_grant_role", {
      p_user: admin.id,
      p_role: "super_admin",
    });
    expect(direct.error?.code).toBe("42501");
    const direct2 = await studentA.client.rpc("admin_grant_role", {
      p_user: studentA.id,
      p_role: "super_admin",
    });
    expect(direct2.error?.code).toBe("42501");
    const insert = await studentA.client
      .from("user_roles")
      .insert({ user_id: studentA.id, role: "super_admin" });
    expect(insert.error).not.toBeNull();
    expect(
      (await getMyAccess(studentA.client)).ok && (await getMyAccess(studentA.client)),
    ).toMatchObject({
      value: { roles: ["student"] },
    });
  });

  it("refuses owner-only operations to an admin", async () => {
    expect(code(await listStaff(admin.client))).toBe("forbidden");
    expect(code(await setFeatureFlag(admin.client, { key: "ads.enabled", enabled: "true" }))).toBe(
      "forbidden",
    );
    expect(
      code(await changeStaffRole(admin.client, "revoke", { userId: support.id, role: "support" })),
    ).toBe("forbidden");
    expect(code(await listStudents(admin.client, { q: "", page: 1 }))).toBe("forbidden");
    // Content work stays available to the admin.
    expect(code(await getCurriculum(admin.client, "CBSE"))).toBe("ok");
    expect(code(await getContentInventory(admin.client))).toBe("ok");
  });

  it("keeps student A out of student B's rows", async () => {
    const profile = await studentA.client.from("profiles").select("id").eq("id", studentB.id);
    expect(profile.data).toEqual([]);
    const attempts = await studentA.client
      .from("exam_attempts")
      .select("id")
      .eq("user_id", studentB.id);
    expect(attempts.data).toEqual([]);
    const enrol = await studentA.client
      .from("student_track_enrollments")
      .select("id")
      .eq("user_id", studentB.id);
    expect(enrol.data).toEqual([]);
  });

  it("lets support find, open and suspend a student, and the suspension blocks sign-in", async () => {
    const list = await listStudents(support.client, { q: studentB.email, page: 1 });
    if (!list.ok) throw new Error(list.error.message);
    expect(list.value.rows.map((r) => r.id)).toEqual([studentB.id]);

    const detail = await getStudent(support.client, studentB.id);
    if (!detail.ok) throw new Error(detail.error.message);
    expect(detail.value).not.toHaveProperty("date_of_birth");

    expect(
      code(
        await setStudentStatus(support.client, {
          userId: studentB.id,
          status: "suspended",
          reason: "",
        }),
      ),
    ).toBe("invalid_input");
    const done = await setStudentStatus(support.client, {
      userId: studentB.id,
      status: "suspended",
      reason: "Integration test of suspension",
    });
    expect(done).toEqual({ ok: true, value: "suspended" });

    // The existing session no longer counts as active: the status is read per request ...
    const status = await getMyAccountStatus(studentB.client);
    expect(status).toEqual({ ok: true, value: "suspended" });
    // ... and signing in again is refused by Supabase Auth (banned).
    const again = await anonClient().auth.signInWithPassword({
      email: studentB.email,
      password: "irrelevant-Pw-1",
    });
    expect(again.error?.code).toBe("user_banned");

    expect(
      await setStudentStatus(support.client, { userId: studentB.id, status: "active" }),
    ).toEqual({
      ok: true,
      value: "active",
    });
  });

  it("applies the owner's role grant and revocation to the existing session at once", async () => {
    const found = await findAccount(owner.client, { email: studentA.email.toUpperCase() });
    if (!found.ok || !found.value) throw new Error("lookup failed");
    expect(found.value.id).toBe(studentA.id);

    expect(
      code(await changeStaffRole(owner.client, "grant", { userId: studentA.id, role: "reviewer" })),
    ).toBe("ok");
    const after = await getMyAccess(studentA.client);
    expect(after.ok && after.value.permissions.has("admin.access")).toBe(true);

    expect(
      code(
        await changeStaffRole(owner.client, "revoke", { userId: studentA.id, role: "reviewer" }),
      ),
    ).toBe("ok");
    const revoked = await getMyAccess(studentA.client);
    expect(revoked.ok && revoked.value.permissions.has("admin.access")).toBe(false);

    // The owner cannot touch their own roles.
    expect(
      code(await changeStaffRole(owner.client, "grant", { userId: owner.id, role: "support" })),
    ).toBe("forbidden");
  });

  it("records every privileged write in the audit log", async () => {
    const log = await owner.client.rpc("admin_audit_log", { p_limit: 200 });
    if (log.error) throw new Error(log.error.message);
    const actions = (log.data ?? []).map((r) => `${r.action}:${r.entity_id}`);
    expect(actions).toContain(`students.status_changed:${studentB.id}`);
    expect(actions).toContain(`students.viewed:${studentB.id}`);
    expect(actions).toContain(`user_roles.insert:${studentA.id}`);
    expect(actions).toContain(`user_roles.delete:${studentA.id}`);
  });
});
