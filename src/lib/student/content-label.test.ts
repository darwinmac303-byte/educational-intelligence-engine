import { describe, expect, it } from "vitest";
import { questionLabel } from "./content-label";

describe("content labels", () => {
  it("labels synthetic and unreviewed items, and never says verified", () => {
    const cases = [
      ["synthetic_fixture", "draft"],
      ["synthetic_fixture", "published"],
      ["ai_generated", "in_review"],
      ["ai_generated", "published"],
      ["owner_authored", "draft"],
      ["owner_authored", "published"],
      [null, null],
    ] as const;
    for (const [o, w] of cases) {
      const l = questionLabel(o, w);
      expect(`${l.text} ${l.detail}`).not.toMatch(/verified|official exam question\b(?! and)/i);
    }
    expect(questionLabel("synthetic_fixture", "published").tone).toBe("warning");
    expect(questionLabel("ai_generated", "in_review").text).toMatch(/not reviewed/);
    expect(questionLabel("owner_authored", "draft").text).toBe("Not reviewed");
  });
});
