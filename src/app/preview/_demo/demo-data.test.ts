import { describe, expect, it } from "vitest";
import { DEMO_ITEMS, DEMO_KEYS, demoAttempt, demoResult } from "./demo-data";

// The demo answers are elementary arithmetic: recompute them rather than trust the table.
describe("preview demo data", () => {
  it("has the keys the explanations compute", () => {
    expect(120 / 20).toBe(6); // demo-q1: option B = 6 m/s
    expect(DEMO_ITEMS[0]?.options[1]?.body).toBe("6 m/s");
    expect(DEMO_KEYS["demo-q2"]?.correct).toBe(12 / 3);
    expect(36 / 18).toBe(2); // demo-q3: option C = 2
    expect(DEMO_ITEMS[2]?.options[2]?.body).toBe("2");
    expect(DEMO_ITEMS[4]?.options[2]?.body).toBe(String(2 * 4 + 3));
    expect(DEMO_KEYS["demo-q6"]?.correct).toBe((10 * 11) / 2);
  });

  it("labels every item as a synthetic, unreviewed fixture with demo marking", () => {
    for (const q of demoAttempt("exam", new Date()).questions) {
      expect(q.origin).toBe("synthetic_fixture");
      expect(q.workflowState).not.toBe("published");
      expect(q.marking.official).toBe(false);
      expect(q.stem.startsWith("Demo question.")).toBe(true);
    }
  });

  it("builds a consistent demo result", () => {
    const r = demoResult(new Date("2026-12-09T10:00:00Z"));
    expect(r.result).toMatchObject({
      correct: 4,
      incorrect: 1,
      unanswered: 1,
      score: 4,
      maxScore: 6,
    });
    expect(r.questions.every((q) => q.response?.locked)).toBe(true);
  });
});
