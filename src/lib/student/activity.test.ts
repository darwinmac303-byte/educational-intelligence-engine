import { describe, expect, it } from "vitest";
import {
  attemptLabel,
  attemptsInContext,
  chapterTouches,
  eventsInContext,
  mistakeGroups,
  recentMistakes,
  savedInContext,
} from "./activity";
import { buildContexts } from "./contexts";

const [cbse11] = buildContexts(
  [{ id: "e", trackCode: "CBSE", trackName: "CBSE", targetYear: null, isPrimary: true }],
  "11",
);
const [jee] = buildContexts(
  [{ id: "j", trackCode: "JEE_MAIN", trackName: "JEE Main", targetYear: null, isPrimary: true }],
  "11",
);
const ev = (
  chapterCode: string,
  isCorrect: boolean | null,
  answeredAt: string | null = "2026-12-08T10:00:00Z",
) => ({
  attemptId: "a",
  chapterCode,
  chapterName: chapterCode,
  subjectCode: "physics",
  answeredAt,
  isCorrect,
});
const class11 = new Set(["cbse-phy-11-c02"]);

describe("context activity", () => {
  it("keeps CBSE events to the context's class and leaves other tracks whole", () => {
    const events = [ev("cbse-phy-11-c02", true), ev("cbse-phy-12-c01", false)];
    expect(eventsInContext(events, cbse11!, class11).map((e) => e.chapterCode)).toEqual([
      "cbse-phy-11-c02",
    ]);
    expect(eventsInContext(events, jee!, new Set())).toHaveLength(2);
  });

  it("keeps CBSE attempts to chapters of the class", () => {
    const attempts = [
      { id: 1, scope: { subject: null, chapter: "cbse-phy-11-c02" } },
      { id: 2, scope: { subject: null, chapter: "cbse-phy-12-c01" } },
      { id: 3, scope: { subject: "physics", chapter: null } },
    ];
    expect(attemptsInContext(attempts, cbse11!, class11).map((a) => a.id)).toEqual([1]);
    expect(attemptsInContext(attempts, jee!, class11)).toHaveLength(3);
  });

  it("summarises chapters and ignores unanswered exam questions", () => {
    const t = chapterTouches([
      ev("c1", true, "2026-12-01T00:00:00Z"),
      ev("c1", false, "2026-12-05T00:00:00Z"),
      ev("c1", null, null),
    ]).get("c1");
    expect(t).toMatchObject({ answered: 2, correct: 1 });
    expect(t?.lastAnsweredAt?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });

  it("lists recent mistakes newest first", () => {
    const list = recentMistakes(
      [
        ev("a", false, "2026-12-01T00:00:00Z"),
        ev("b", false, "2026-12-08T00:00:00Z"),
        ev("c", true),
        ev("d", false, "2026-11-01T00:00:00Z"),
      ],
      new Date("2026-11-25T00:00:00Z"),
    );
    expect(list.map((e) => e.chapterCode)).toEqual(["b", "a"]);
  });

  it("labels attempts from their scope", () => {
    const names = {
      subjects: new Map([["physics", "Physics"]]),
      chapters: new Map([["c1", "Optics"]]),
    };
    expect(attemptLabel({ mode: "practice", scope: { subject: null, chapter: "c1" } }, names)).toBe(
      "Practice · Optics",
    );
    expect(
      attemptLabel({ mode: "exam", scope: { subject: "physics", chapter: null } }, names),
    ).toBe("Timed test · Physics");
    expect(attemptLabel({ mode: "exam", scope: { subject: null, chapter: null } }, names)).toBe(
      "Timed test · All subjects",
    );
  });
});

describe("mistakeGroups", () => {
  const q = (
    questionId: string,
    chapterCode: string,
    isCorrect: boolean,
    answeredAt: string,
    attemptId = "a1",
  ) => ({
    questionId,
    attemptId,
    chapterCode,
    chapterName: chapterCode,
    subjectCode: "physics",
    answeredAt,
    isCorrect,
  });

  it("counts each question once, by its latest answer", () => {
    const groups = mistakeGroups([
      q("q1", "c1", false, "2026-12-01T10:00:00Z"),
      q("q1", "c1", true, "2026-12-03T10:00:00Z", "a2"),
      q("q2", "c1", false, "2026-12-02T10:00:00Z"),
      q("q2", "c1", false, "2026-12-04T10:00:00Z", "a3"),
      q("q3", "c1", true, "2026-12-04T10:00:00Z"),
    ]);
    expect(groups).toEqual([
      expect.objectContaining({
        chapterCode: "c1",
        open: 1,
        fixed: 1,
        latestAttemptId: "a3",
        lastWrongAt: "2026-12-04T10:00:00Z",
      }),
    ]);
  });

  it("lists chapters with open mistakes first, then by recency, and ignores unanswered", () => {
    const groups = mistakeGroups([
      q("q1", "fixed", false, "2026-12-08T10:00:00Z"),
      q("q1", "fixed", true, "2026-12-09T10:00:00Z"),
      q("q2", "old", false, "2026-12-01T10:00:00Z"),
      q("q3", "new", false, "2026-12-05T10:00:00Z"),
      { ...q("q4", "skipped", false, "2026-12-05T10:00:00Z"), isCorrect: null },
    ]);
    expect(groups.map((g) => g.chapterCode)).toEqual(["new", "old", "fixed"]);
  });

  it("is empty with no wrong answers", () => {
    expect(mistakeGroups([q("q1", "c1", true, "2026-12-01T10:00:00Z")])).toEqual([]);
  });
});

describe("savedInContext", () => {
  const items = [
    { id: 1, trackCode: "CBSE", chapterCode: "cbse-phy-11-c02" },
    { id: 2, trackCode: "CBSE", chapterCode: "cbse-phy-12-c01" },
    { id: 3, trackCode: "CBSE", chapterCode: null },
    { id: 4, trackCode: "JEE_MAIN", chapterCode: null },
    { id: 5 },
  ];

  it("keeps CBSE bookmarks to the class's chapters", () => {
    expect(savedInContext(items, cbse11!, class11).map((i) => i.id)).toEqual([1]);
  });

  it("keeps other tracks whole and drops untagged items", () => {
    expect(savedInContext(items, jee!, new Set()).map((i) => i.id)).toEqual([4]);
  });
});
