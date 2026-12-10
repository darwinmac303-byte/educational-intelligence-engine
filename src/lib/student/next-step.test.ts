import { describe, expect, it } from "vitest";
import { nextStep, type NextStepInput } from "./next-step";

const now = new Date("2026-12-09T10:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const base: NextStepInput = {
  now,
  openAttempts: [],
  chapters: [],
  recentWrong: 0,
  syllabus: [
    { code: "c1", name: "Units", href: "/learn/x/physics/c1", answered: 3 },
    { code: "c2", name: "Kinematics", href: "/learn/x/physics/c2", answered: 0 },
  ],
};

describe("next step rule", () => {
  it("resumes the newest open attempt first", () => {
    const s = nextStep({
      ...base,
      recentWrong: 4,
      openAttempts: [
        { id: "old", title: "A", mode: "practice", startedAt: daysAgo(2), deadlineAt: null },
        {
          id: "new",
          title: "B",
          mode: "exam",
          startedAt: daysAgo(0),
          deadlineAt: new Date(now.getTime() + 60_000),
        },
      ],
    });
    expect(s.kind).toBe("resume");
    expect(s.href).toBe("/attempts/new");
  });

  it("skips tests whose time has run out", () => {
    const s = nextStep({
      ...base,
      openAttempts: [
        { id: "late", title: "A", mode: "exam", startedAt: daysAgo(1), deadlineAt: daysAgo(0.5) },
      ],
    });
    expect(s.kind).toBe("start_chapter");
  });

  it("continues the most recent chapter still building evidence within 14 days", () => {
    const s = nextStep({
      ...base,
      recentWrong: 2,
      chapters: [
        {
          code: "a",
          name: "Old",
          href: "/a",
          lastAnsweredAt: daysAgo(20),
          evidenceComplete: false,
        },
        { code: "b", name: "Done", href: "/b", lastAnsweredAt: daysAgo(1), evidenceComplete: true },
        {
          code: "c",
          name: "Optics",
          href: "/c",
          lastAnsweredAt: daysAgo(3),
          evidenceComplete: false,
        },
      ],
    });
    expect(s).toMatchObject({ kind: "continue_chapter", href: "/c", title: "Continue Optics" });
  });

  it("then reviews recent mistakes", () => {
    expect(nextStep({ ...base, recentWrong: 1 }).kind).toBe("review_mistakes");
  });

  it("then starts the first unpractised chapter, else the practice hub", () => {
    expect(nextStep(base)).toMatchObject({ kind: "start_chapter", href: "/learn/x/physics/c2" });
    expect(nextStep({ ...base, syllabus: [] }).kind).toBe("practice");
  });

  it("always explains itself", () => {
    for (const s of [nextStep(base), nextStep({ ...base, recentWrong: 3 })])
      expect(s.reason.length).toBeGreaterThan(10);
  });
});
