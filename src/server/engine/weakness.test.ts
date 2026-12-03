import { describe, expect, it } from "vitest";
import { simulateWeaknessValidation as simulate } from "./weakness-sim";
import {
  analyseTrack,
  assignSessions,
  estimateAbility,
  levelLogit,
  normalCdf,
  type AttemptWindow,
  type ResponseEvent,
} from "./weakness";

const T0 = Date.UTC(2026, 11, 1, 8);
const at = (min: number) => new Date(T0 + min * 60000);

function ev(p: Partial<ResponseEvent> & { min: number }): ResponseEvent {
  return {
    questionId: p.questionId ?? `q${Math.random()}`,
    attemptId: p.attemptId ?? "a1",
    mode: p.mode ?? "practice",
    trackCode: p.trackCode ?? "JEE_MAIN",
    subjectCode: p.subjectCode ?? "physics",
    chapterCode: p.chapterCode ?? "c1",
    chapterName: p.chapterName ?? "Chapter 1",
    answeredAt: at(p.min),
    isCorrect: p.isCorrect ?? true,
    difficulty: p.difficulty ?? 3,
  };
}

describe("sessions (§8.1)", () => {
  it("splits practice after a 30-minute gap and keeps an exam as one session", () => {
    const events = [
      ev({ min: 0 }),
      ev({ min: 29 }),
      ev({ min: 60 }),
      ev({ min: 200, mode: "exam", attemptId: "x" }),
      ev({ min: 300, mode: "exam", attemptId: "x" }),
    ];
    const s = assignSessions(events, []);
    expect(s.get(events[0]!)).toBe(s.get(events[1]!));
    expect(s.get(events[2]!)).not.toBe(s.get(events[1]!));
    expect(s.get(events[3]!)).toBe(s.get(events[4]!));
  });

  it("ends a practice session when an exam starts in between", () => {
    const events = [ev({ min: 0 }), ev({ min: 20 })];
    const windows: AttemptWindow[] = [
      { attemptId: "x", mode: "exam", trackCode: "JEE_MAIN", startedAt: at(10), endedAt: at(15) },
    ];
    const s = assignSessions(events, windows);
    expect(s.get(events[0]!)).not.toBe(s.get(events[1]!));
  });

  it("keeps practice sessions per track", () => {
    const events = [ev({ min: 0 }), ev({ min: 5, trackCode: "NEET_UG" })];
    const s = assignSessions(events, []);
    expect(s.get(events[0]!)).not.toBe(s.get(events[1]!));
  });
});

describe("evidence rules", () => {
  it("shows no label below the approved chapter minimum and says what is missing", () => {
    const events = Array.from({ length: 10 }, (_, i) => ev({ min: i, isCorrect: false }));
    const r = analyseTrack("JEE_MAIN", events, []);
    expect(r.chapters[0]?.confidence).toBe("insufficient");
    expect(r.chapters[0]?.missing).toEqual({ items: 5, sessions: 2 });
    expect(r.weakestChapters).toEqual([]);
    expect(r.preliminaryChapters.map((c) => c.code)).toEqual(["c1"]);
  });

  it("counts repeated questions once, using the first attempt", () => {
    const events = [
      ev({ min: 0, questionId: "q", isCorrect: false }),
      ev({ min: 100, questionId: "q", isCorrect: true, attemptId: "a2" }),
    ];
    const r = analyseTrack("JEE_MAIN", events, []);
    expect(r.overall).toMatchObject({ items: 1, correct: 0 });
  });

  it("never uses another track's answers", () => {
    const events = [ev({ min: 0, trackCode: "NEET_UG" })];
    expect(analyseTrack("JEE_MAIN", events, []).overall.items).toBe(0);
  });

  it("estimates higher ability for more correct answers on harder items", () => {
    const easyRight = estimateAbility(
      Array.from({ length: 20 }, () => ({ b: levelLogit(1), correct: true })),
    );
    const hardRight = estimateAbility(
      Array.from({ length: 20 }, () => ({ b: levelLogit(5), correct: true })),
    );
    expect(hardRight.theta).toBeGreaterThan(easyRight.theta);
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.645)).toBeCloseTo(0.95, 3);
  });
});

describe("framework validation on synthetic students (§8.6)", () => {
  it("keeps false positives at Moderate+ at or below 5% from the High minimum upwards", () => {
    for (const n of [32, 64])
      expect(simulate(42, 200, n).falsePositiveRate).toBeLessThanOrEqual(0.05);
  });
  it("recovers at least 70% of clearly weak chapters at High once evidence is large", () => {
    // Measured, not assumed: at 32 items per chapter recall is far lower
    // (see docs/EVALUATION_REPORT.md). This guards against regressions.
    expect(simulate(42, 200, 96).recallAtHighClearlyWeak).toBeGreaterThanOrEqual(0.7);
  });
});
