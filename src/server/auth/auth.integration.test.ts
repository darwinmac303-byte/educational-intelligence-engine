import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listActiveTracks } from "@/server/curriculum";
import {
  anonClient,
  createSignedInUser,
  deleteUser,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getSessionUser, signInWithPassword } from "./index";
import { enrollInTrack, listOwnEnrollments } from "./enrollment-service";
import { getOwnProfile, updateOwnProfile } from "./profile-service";

describe.skipIf(!integrationEnabled)("auth services against local Supabase", () => {
  let a: TestUser;
  let b: TestUser;

  beforeAll(async () => {
    a = await createSignedInUser("Asha Test");
    b = await createSignedInUser();
  });

  afterAll(async () => {
    await Promise.all([a && deleteUser(a.id), b && deleteUser(b.id)]);
  });

  it("verifies the session from the JWT", async () => {
    const session = await getSessionUser(a.client);
    expect(session).toEqual({ ok: true, value: { id: a.id, email: a.email } });
    expect((await getSessionUser(anonClient())).ok).toBe(false);
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const wrong = await signInWithPassword(anonClient(), {
      email: a.email,
      password: "Wrongpass1",
    });
    const unknown = await signInWithPassword(anonClient(), {
      email: "nobody@example.test",
      password: "Wrongpass1",
    });
    expect(wrong).toEqual(unknown);
    expect(wrong.ok).toBe(false);
  });

  it("creates a profile at sign-up with the provider name", async () => {
    const profile = await getOwnProfile(a.client, a.id);
    expect(profile.ok && profile.value.displayName).toBe("Asha Test");
    const unnamed = await getOwnProfile(b.client, b.id);
    expect(unnamed.ok && unnamed.value.displayName).toBeNull();
  });

  it("updates the caller's own profile and validates input first", async () => {
    const updated = await updateOwnProfile(a.client, a.id, {
      displayName: " Asha ",
      classLevel: "11",
    });
    expect(updated.ok && updated.value).toMatchObject({ displayName: "Asha", classLevel: "11" });

    const invalid = await updateOwnProfile(a.client, a.id, { classLevel: "13" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe("invalid_input");
  });

  it("never reads or changes another student's profile", async () => {
    const read = await getOwnProfile(b.client, a.id);
    expect(read.ok ? "found" : read.error.code).toBe("not_found");

    const write = await updateOwnProfile(b.client, a.id, { displayName: "Intruder" });
    expect(write.ok ? "written" : write.error.code).toBe("not_found");
    const still = await getOwnProfile(a.client, a.id);
    expect(still.ok && still.value.displayName).toBe("Asha");
  });

  it("lists the internal tracks to a synthetic account and enrols the caller", async () => {
    // ADR-033: JEE Advanced is planned, so it is not offered.
    const tracks = await listActiveTracks(a.client);
    expect(tracks.ok && tracks.value.map((t) => t.code)).toEqual(["CBSE", "JEE_MAIN", "NEET_UG"]);
    if (!tracks.ok) return;
    const [cbse, jeeMain] = tracks.value;
    if (!cbse || !jeeMain) throw new Error("tracks missing");

    expect(
      (await enrollInTrack(a.client, { trackId: jeeMain.id, targetYear: 2027, isPrimary: true }))
        .ok,
    ).toBe(true);
    // Switching the primary track demotes the previous one.
    expect((await enrollInTrack(a.client, { trackId: cbse.id, isPrimary: true })).ok).toBe(true);

    const duplicate = await enrollInTrack(a.client, { trackId: cbse.id });
    expect(duplicate.ok ? "ok" : duplicate.error.code).toBe("conflict");

    const mine = await listOwnEnrollments(a.client);
    expect(mine.ok && mine.value.map((e) => [e.trackCode, e.isPrimary, e.targetYear])).toEqual([
      ["CBSE", true, null],
      ["JEE_MAIN", false, 2027],
    ]);

    const theirs = await listOwnEnrollments(b.client);
    expect(theirs.ok && theirs.value).toEqual([]);
  });

  it("rejects an unknown track id", async () => {
    const result = await enrollInTrack(a.client, {
      trackId: "0b7a3c1e-5d2f-4a8b-9c3d-1e2f3a4b5c6d",
    });
    expect(result.ok ? "ok" : result.error.code).toBe("invalid_input");
  });
});
