import { describe, expect, it } from "vitest";
import type { AttemptView } from "@/server/exams";
import { chapterRows, officialMarking, outcomeOf, subjectRows, totalTimeMs } from "./outcome";

const marking = { scheme: "x", correct: 4, incorrect: -1, unanswered: 0, official: true };
const q = (id: string, isCorrect: boolean | null, time = 1000, subject = "physics") => ({
  id,
  position: 1,
  type: "mcq_single",
  stem: "",
  origin: "synthetic_fixture",
  workflowState: "draft",
  subject: { code: subject, name: subject === "physics" ? "Physics" : "Chemistry" },
  options: [],
  answerUnit: null,
  marking,
  response:
    isCorrect === undefined
      ? null
      : {
          selected: [],
          text: "",
          status: "answered",
          isCorrect,
          score: 0,
          locked: false,
          timeSpentMs: time,
        },
  review: null,
});

const attempt = {
  id: "a1",
  title: "T",
  trackCode: "JEE_MAIN",
  mode: "exam",
  status: "submitted",
  startedAt: "",
  deadlineAt: null,
  submittedAt: null,
  serverNow: "",
  questions: [q("1", true, 30_000), q("2", false, 20_000, "chemistry"), q("3", null, 0)],
  result: {
    score: 3,
    maxScore: 12,
    correct: 1,
    incorrect: 1,
    unanswered: 1,
    perSubject: {
      physics: { score: 4, max: 8, correct: 1, total: 2 },
      chemistry: { score: -1, max: 4, correct: 0, total: 1 },
    },
  },
} as unknown as AttemptView;

describe("attempt outcome shaping", () => {
  it("classifies each question", () => {
    expect(attempt.questions.map(outcomeOf)).toEqual(["correct", "incorrect", "unanswered"]);
  });

  it("names subject rows from the attempt and ignores malformed entries", () => {
    expect(subjectRows(attempt)).toEqual([
      { code: "physics", name: "Physics", score: 4, max: 8, correct: 1, total: 2 },
      { code: "chemistry", name: "Chemistry", score: -1, max: 4, correct: 0, total: 1 },
    ]);
    expect(subjectRows({ ...attempt, result: { ...attempt.result!, perSubject: [] } })).toEqual([]);
  });

  it("builds chapter rows for this attempt only", () => {
    const ev = (attemptId: string, chapterCode: string, isCorrect: boolean | null) => ({
      questionId: "q",
      attemptId,
      mode: "exam" as const,
      subjectCode: "physics",
      chapterCode,
      chapterName: chapterCode.toUpperCase(),
      answeredAt: null,
      isCorrect,
    });
    const rows = chapterRows(
      [ev("a1", "b", true), ev("a1", "b", false), ev("a1", "a", null), ev("other", "a", true)],
      "a1",
    );
    expect(rows).toEqual([
      { code: "a", name: "A", correct: 0, answered: 0, unanswered: 1 },
      { code: "b", name: "B", correct: 1, answered: 2, unanswered: 0 },
    ]);
  });

  it("sums time and detects official marking", () => {
    expect(totalTimeMs(attempt)).toBe(50_000);
    expect(officialMarking(attempt)).toBe(true);
  });
});
