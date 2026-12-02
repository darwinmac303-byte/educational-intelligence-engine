import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveAnswer, startAttempt } from "@/server/exams";
import {
  createSignedInUser,
  deleteUser,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getTrackAnalysis } from "./index";

describe.skipIf(!integrationEnabled)("analytics against local Supabase", () => {
  let a: TestUser;
  let b: TestUser;
  beforeAll(async () => {
    a = await createSignedInUser("Analytics A");
    b = await createSignedInUser("Analytics B");
  });
  afterAll(async () => {
    await deleteUser(a.id);
    await deleteUser(b.id);
  });

  it("builds the analysis from the student's own graded answers only", async () => {
    const started = await startAttempt(a.client, {
      track: "JEE_MAIN",
      mode: "practice",
      subject: "physics",
      count: 5,
    });
    if (!started.ok) throw new Error(started.error.message);
    const { data: aqs } = await a.client
      .from("attempt_questions")
      .select("id, questions(type)")
      .eq("attempt_id", started.value.id);
    for (const q of aqs ?? []) {
      const choice = q.questions?.type === "mcq_single";
      await saveAnswer(a.client, q.id, choice ? { selected: ["A"] } : { text: "1" });
    }
    const mine = await getTrackAnalysis(a.client, "JEE_MAIN");
    expect(mine.ok).toBe(true);
    if (!mine.ok) return;
    expect(mine.value.overall.items).toBe(aqs?.length);
    expect(mine.value.overall.sessions).toBe(1);
    expect(mine.value.weakestChapters).toEqual([]);
    expect(mine.value.chapters.every((c) => c.confidence === "insufficient")).toBe(true);
    expect(mine.value.chapters.every((c) => c.code.startsWith("jm-phy-"))).toBe(true);

    const other = await getTrackAnalysis(b.client, "JEE_MAIN");
    expect(other.ok && other.value.overall.items).toBe(0);
    const otherTrack = await getTrackAnalysis(a.client, "NEET_UG");
    expect(otherTrack.ok && otherTrack.value.overall.items).toBe(0);
  });

  it("rejects unknown tracks", async () => {
    const r = await getTrackAnalysis(a.client, "SAT");
    expect(r.ok ? null : r.error.code).toBe("not_found");
  });
});
