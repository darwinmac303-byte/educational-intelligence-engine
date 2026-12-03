import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { ingestQuestion } from "./index";

const uniq = () => randomUUID().slice(0, 8);

function projectile(code: string, speed: number, topic = "jm-phy-u02-c1-t02") {
  return {
    code,
    type: "numerical",
    stem: `A stone is projected from level ground at ${speed} m/s at 45° to the horizontal. Taking g = 10 m/s², find the horizontal range of the projectile in metres. [${code}]`,
    key: { type: "numerical", value: (speed * speed) / 10, unit: "m", tolerance: { rel: 0.01 } },
    solution: {
      parameters: { u: speed, g: 10, theta: 45 },
      steps: [{ name: "R", expr: "u^2 sin(rad(2 theta)) / g", unit: "m" }],
      answer: "R",
    },
    explanation: "R = u² sin 2θ / g.",
    tracks: { JEE_MAIN: topic },
  };
}

describe.skipIf(!integrationEnabled)("question ingestion against local Supabase", () => {
  let admin: TestUser;
  let student: TestUser;

  beforeAll(async () => {
    admin = await createSignedInUser("Content Admin");
    student = await createSignedInUser("Student");
    await grantRole(admin.id, "content_admin");
  });

  afterAll(async () => {
    await admin.client.from("questions").delete().like("code", "it-%");
    await deleteUser(admin.id);
    await deleteUser(student.id);
  });

  it("verifies and stores a question as a draft at the topic a person named", async () => {
    const code = `it-${uniq()}`;
    const r = await ingestQuestion(admin.client, projectile(code, 20));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.verification).toBe("verified");
    expect(r.value.tracks).toEqual([
      expect.objectContaining({
        track: "JEE_MAIN",
        classifiedBy: "author",
        topicCode: "jm-phy-u02-c1-t02",
      }),
    ]);
    const { data } = await admin.client
      .from("questions")
      .select("workflow_state, origin")
      .eq("code", code)
      .single();
    expect(data).toEqual({ workflow_state: "draft", origin: "owner_authored" });
  });

  it("only suggests a topic for 'auto' and stores nothing while the release gate is not met", async () => {
    const code = `it-${uniq()}`;
    const r = await ingestQuestion(admin.client, projectile(code, 20, "auto"));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.message).toMatch(/Suggested JEE_MAIN topic: jm-phy-u02-c1-t02/);
    expect(r.error.fields).toEqual({ "tracks.JEE_MAIN": "suggested: jm-phy-u02-c1-t02" });
    const { data } = await admin.client.from("questions").select("id").eq("code", code);
    expect(data).toEqual([]);
  });

  it("rejects a key that disagrees with the reference solution", async () => {
    const q = projectile(`it-${uniq()}`, 20);
    const r = await ingestQuestion(admin.client, { ...q, key: { ...q.key, value: 50 } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("invalid_input");
    expect(r.error.fields).toHaveProperty("key_mismatch");
  });

  it("rejects a topic from another track's syllabus", async () => {
    const r = await ingestQuestion(admin.client, {
      ...projectile(`it-${uniq()}`, 30),
      tracks: { JEE_MAIN: "cbse-phy-11-c03-t02" },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toMatch(/not in the current JEE_MAIN syllabus/);
  });

  it("rejects duplicates and students", async () => {
    const q = projectile(`it-${uniq()}`, 40);
    expect((await ingestQuestion(admin.client, q)).ok).toBe(true);
    const dup = await ingestQuestion(admin.client, { ...q, code: `it-${uniq()}` });
    expect(dup.ok ? null : dup.error.code).toBe("conflict");
    const byStudent = await ingestQuestion(student.client, projectile(`it-${uniq()}`, 50));
    expect(byStudent.ok ? null : byStudent.error.code).toBe("forbidden");
  });

  it("abstains instead of guessing when the text matches nothing", async () => {
    const r = await ingestQuestion(admin.client, {
      code: `it-${uniq()}`,
      type: "integer",
      stem: "Write the number of letters in the word banana.",
      key: { type: "integer", value: 6 },
      explanation: "b-a-n-a-n-a",
      tracks: { NEET_UG: "auto" },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toMatch(/Could not place/);
  });
});
