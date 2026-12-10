import { describe, expect, it } from "vitest";
import { WEAKNESS_CONFIG } from "@/server/engine/weakness";
import { CHAPTER_MINIMUM, chapterEvidence } from "./evidence";

describe("chapter evidence", () => {
  it("mirrors the approved engine minimums", () => {
    expect(CHAPTER_MINIMUM.items).toBe(WEAKNESS_CONFIG.chapter.minItems);
    expect(CHAPTER_MINIMUM.sessions).toBe(WEAKNESS_CONFIG.chapter.minSessions);
  });

  it("says not started with no answers", () => {
    const e = chapterEvidence(null);
    expect(e.state).toBe("none");
    expect(e.fraction).toBe(0);
  });

  it("is building until both minimums are met, limited by the slower one", () => {
    const e = chapterEvidence({ items: 20, sessions: 1, correct: 12 });
    expect(e.state).toBe("building");
    expect(e.detail).toBe("15 of 15 answers, 1 of 3 sessions");
    expect(e.fraction).toBeCloseTo(1 / 3);
  });

  it("is enough at 15 answers over 3 sessions, and never claims mastery", () => {
    const e = chapterEvidence({ items: 15, sessions: 3, correct: 2 });
    expect(e.state).toBe("enough");
    for (const text of [e.label, e.detail]) expect(text).not.toMatch(/master|rank|predict|weak/i);
  });
});
