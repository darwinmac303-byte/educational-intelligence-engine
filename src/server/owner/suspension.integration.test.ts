import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMyAccountStatus } from "@/server/authz";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { listStudents, setStudentStatus } from "./index";

// Suspension against the local stack with real sessions: the student's
// client below signs in once and keeps the same access token through
// suspension and reactivation, exactly like an open browser tab. Before
// migration 20261210110000 that token kept reading the student's rows for up
// to an hour after suspension. Synthetic users only.
describe.skipIf(!integrationEnabled)("suspension of an existing session", () => {
  let support: TestUser;
  let owner: TestUser;
  let student: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    support = await createSignedInUser("SX Support");
    owner = await createSignedInUser("SX Owner");
    student = await createSignedInUser("SX Student");
    other = await createSignedInUser("SX Other Student");
    await grantRole(support.id, "support");
    await grantRole(owner.id, "super_admin");
  });
  afterAll(async () => {
    for (const u of [support, owner, student, other]) await deleteUser(u.id);
  });

  async function probe(c: TestUser["client"]) {
    const profile = await c.from("profiles").select("id");
    const enrol = await c.from("student_track_enrollments").select("track_id");
    const windows = await c.rpc("my_attempt_windows", { p_track: "NEET_UG" });
    const update = await c
      .from("profiles")
      .update({ display_name: "Changed while probing" })
      .eq("id", student.id)
      .select("id");
    return {
      profile: profile.error?.code ?? profile.data,
      enrol: enrol.error?.code ?? "ok",
      windows: windows.error?.code ?? "ok",
      update: update.error?.code ?? update.data?.length,
    };
  }

  it("blocks an existing session at once and restores it on reactivation", async () => {
    // 1. Active student: own data readable, writable, function calls allowed.
    const token = (await student.client.auth.getSession()).data.session?.access_token;
    expect(token).toBeTruthy();
    expect(await probe(student.client)).toEqual({
      profile: [{ id: student.id }],
      enrol: "ok",
      windows: "ok",
      update: 1,
    });
    expect(await getMyAccountStatus(student.client)).toEqual({ ok: true, value: "active" });

    // 2. Suspended: the same, still-unexpired token is refused everywhere.
    expect(
      await setStudentStatus(support.client, {
        userId: student.id,
        status: "suspended",
        reason: "Regression test: existing session",
      }),
    ).toEqual({ ok: true, value: "suspended" });
    expect((await student.client.auth.getSession()).data.session?.access_token).toBe(token);
    expect(await probe(student.client)).toEqual({
      profile: "42501",
      enrol: "42501",
      windows: "42501",
      update: "42501",
    });
    expect(await getMyAccountStatus(student.client)).toEqual({ ok: true, value: "suspended" });
    // The session cannot be renewed either (sessions deleted, user banned).
    expect((await student.client.auth.refreshSession()).error).toBeTruthy();

    // Other students, support and the owner keep working.
    expect((await other.client.from("profiles").select("id")).data).toEqual([{ id: other.id }]);
    const list = await listStudents(owner.client, { q: student.email, page: 1 });
    expect(list.ok && list.value.rows.map((r) => [r.id, r.account_status])).toEqual([
      [student.id, "suspended"],
    ]);

    // 3. Reactivated: the same token works again on the next request.
    expect(
      await setStudentStatus(support.client, { userId: student.id, status: "active" }),
    ).toEqual({ ok: true, value: "active" });
    expect(await probe(student.client)).toEqual({
      profile: [{ id: student.id }],
      enrol: "ok",
      windows: "ok",
      update: 1,
    });
    expect(await getMyAccountStatus(student.client)).toEqual({ ok: true, value: "active" });
    // Isolation is unchanged after reactivation.
    expect((await student.client.from("profiles").select("id").eq("id", other.id)).data).toEqual(
      [],
    );
  });
});
