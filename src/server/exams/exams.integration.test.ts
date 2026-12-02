import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AnswerKey } from "@/server/engine";
import { verifyAnswer } from "@/server/engine";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getAttempt, saveAnswer, startAttempt, submitAttempt } from "./index";

describe.skipIf(!integrationEnabled)("practice and exams against local Supabase", () => {
  let student: TestUser;
  let admin: TestUser;
  const keys = new Map<string, AnswerKey>();

  beforeAll(async () => {
    student = await createSignedInUser("Exam Student");
    admin = await createSignedInUser("Key Reader");
    await grantRole(admin.id, "content_admin");
    const { data } = await admin.client.from("question_answers").select("question_id, key");
    for (const row of data ?? []) keys.set(row.question_id, row.key as AnswerKey);
  });

  afterAll(async () => {
    await deleteUser(student.id);
    await deleteUser(admin.id);
  });

  async function questionIdsOf(attemptId: string) {
    const { data } = await student.client
      .from("attempt_questions")
      .select("id, question_id, answer_unit")
      .eq("attempt_id", attemptId)
      .order("position");
    return data ?? [];
  }

  function correctAnswerFor(
    key: AnswerKey,
    unit: string | null,
  ): { selected: string[]; text?: undefined } | { text: string; selected?: undefined } {
    if (key.type === "mcq_single") return { selected: [key.correct] };
    if (key.type === "mcq_multi") return { selected: [...key.correct] };
    if (key.type === "integer") return { text: String(key.value) };
    if (key.type === "numerical")
      return { text: unit ? `${key.value} ${unit}` : String(key.value) };
    return { text: "" };
  }

  it("grades every fixture correctly in practice, in agreement with the engine", async () => {
    for (const track of ["CBSE", "JEE_MAIN", "NEET_UG"] as const) {
      const started = await startAttempt(student.client, { track, mode: "practice", count: 200 });
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      for (const aq of await questionIdsOf(started.value.id)) {
        const key = keys.get(aq.question_id)!;
        const answer = correctAnswerFor(key, aq.answer_unit);
        const saved = await saveAnswer(student.client, aq.id, answer);
        expect(saved.ok, `${track} ${aq.question_id}`).toBe(true);
        if (!saved.ok || !saved.value.saved || !saved.value.graded) throw new Error("not graded");
        expect(saved.value.isCorrect).toBe(true);
        const engine = verifyAnswer(
          key,
          answer.selected
            ? { type: "choice", selected: answer.selected }
            : { type: "text", text: answer.text ?? "" },
        );
        expect(engine.status).toBe("correct");
      }
    }
  });

  it("accepts an equivalent answer in another unit and rejects the wrong dimension", async () => {
    const started = await startAttempt(student.client, {
      track: "NEET_UG",
      mode: "practice",
      subject: "physics",
      count: 200,
    });
    if (!started.ok) throw new Error(started.error.message);
    const aqs = await questionIdsOf(started.value.id);
    const withUnit = aqs.find((a) => a.answer_unit === "m");
    expect(withUnit).toBeDefined();
    const key = keys.get(withUnit!.question_id) as Extract<AnswerKey, { type: "numerical" }>;
    const wrongDim = await saveAnswer(student.client, withUnit!.id, { text: `${key.value} kg` });
    expect(wrongDim.ok).toBe(false);
    const inCm = await saveAnswer(student.client, withUnit!.id, { text: `${key.value * 100} cm` });
    expect(inCm.ok && inCm.value.saved && inCm.value.graded && inCm.value.isCorrect).toBe(true);
  });

  it("scores a JEE Main exam with +4/-1 only after submission", async () => {
    const started = await startAttempt(student.client, {
      track: "JEE_MAIN",
      mode: "exam",
      count: 6,
      durationMinutes: 30,
    });
    if (!started.ok) throw new Error(started.error.message);
    const aqs = await questionIdsOf(started.value.id);
    const [first, second, ...rest] = aqs;
    const k1 = keys.get(first!.question_id)!;
    await saveAnswer(student.client, first!.id, correctAnswerFor(k1, first!.answer_unit));
    const saved2 = await saveAnswer(student.client, second!.id, {
      selected: ["A"],
      text: "999999",
    });
    expect(saved2.ok && saved2.value.saved && !saved2.value.graded).toBe(true);

    const before = await getAttempt(student.client, started.value.id);
    expect(before.ok && before.value.questions.every((q) => q.review === null)).toBe(true);

    expect((await submitAttempt(student.client, started.value.id)).ok).toBe(true);
    const after = await getAttempt(student.client, started.value.id);
    if (!after.ok) throw new Error(after.error.message);
    const k2 = keys.get(second!.question_id)!;
    const secondWrong = !(k2.type === "mcq_single"
      ? k2.correct === "A"
      : k2.type === "integer" && k2.value === 999999);
    expect(after.value.result).toMatchObject({
      maxScore: 4 * aqs.length,
      correct: secondWrong ? 1 : 2,
      unanswered: rest.length,
      score: secondWrong ? 3 : 8,
    });
    expect(after.value.questions.every((q) => q.review !== null)).toBe(true);
    const again = await saveAnswer(student.client, first!.id, { selected: ["A"] });
    expect(again.ok).toBe(false);
  });

  it("refuses exam mode where no official pattern is loaded", async () => {
    const r = await startAttempt(student.client, {
      track: "CBSE",
      mode: "exam",
      count: 5,
      durationMinutes: 30,
    });
    expect(r.ok ? null : r.error.code).toBe("invalid_input");
    const adv = await startAttempt(student.client, {
      track: "JEE_ADV",
      mode: "practice",
      count: 5,
    });
    expect(adv.ok ? null : adv.error.code).toBe("not_found");
  });
});
