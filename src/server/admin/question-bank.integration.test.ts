import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getQuestion, listQuestions } from "./question-bank";

// PF-5 first slice: the read-only question bank against the seeded fixtures.
describe.skipIf(!integrationEnabled)("question bank against local Supabase", () => {
  let contributor: TestUser;
  let reviewer: TestUser;
  let student: TestUser;
  beforeAll(async () => {
    contributor = await createSignedInUser("PF5 Contributor");
    reviewer = await createSignedInUser("PF5 Reviewer");
    student = await createSignedInUser("PF5 Student");
    await grantRole(contributor.id, "contributor");
    await grantRole(reviewer.id, "reviewer");
  });
  afterAll(async () => {
    for (const u of [contributor, reviewer, student]) await deleteUser(u.id);
  });

  it("lists, filters and opens questions for staff only", async () => {
    const refused = await listQuestions(student.client, {});
    expect(refused.ok ? "ok" : refused.error.code).toBe("forbidden");

    // A contributor sees only their own questions; the seeded fixtures have no author.
    const own = await listQuestions(contributor.client, { origin: "synthetic_fixture" });
    expect(own.ok && own.value).toEqual([]);

    const fixtures = await listQuestions(reviewer.client, { origin: "synthetic_fixture" });
    if (!fixtures.ok) throw new Error(fixtures.error.message);
    expect(fixtures.value.length).toBeGreaterThan(0);
    expect(fixtures.value.every((q) => q.origin === "synthetic_fixture")).toBe(true);

    const published = await listQuestions(reviewer.client, { state: "published" });
    expect(published.ok && published.value.every((q) => q.workflow_state === "published")).toBe(
      true,
    );

    const bad = await listQuestions(reviewer.client, { state: "nonsense" });
    expect(bad.ok ? "ok" : bad.error.code).toBe("invalid_input");

    const first = fixtures.value[0];
    if (!first) throw new Error("no fixture");
    const detail = await getQuestion(reviewer.client, first.id);
    if (!detail.ok) throw new Error(detail.error.message);
    expect(detail.value.code).toBe(first.code);
    expect(detail.value.content_hash).toMatch(/^[0-9a-f]{64}$/);

    const notMine = await getQuestion(contributor.client, first.id);
    expect(notMine.ok ? "ok" : notMine.error.code).toBe("not_found");
    const missing = await getQuestion(reviewer.client, "00000000-0000-4000-8000-000000000000");
    expect(missing.ok ? "ok" : missing.error.code).toBe("not_found");
  });
});
