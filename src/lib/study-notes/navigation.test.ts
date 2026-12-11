import { describe, expect, it } from "vitest";
import {
  chapterHref,
  downloadName,
  formatBytes,
  isStudySubject,
  LEARNING_OPTIONS,
  neighbours,
  notesFileHref,
  optionHref,
} from "./navigation";

describe("study navigation", () => {
  it("knows the three subjects only", () => {
    expect(["physics", "chemistry", "mathematics"].every(isStudySubject)).toBe(true);
    expect(isStudySubject("biology")).toBe(false);
    expect(isStudySubject("../physics")).toBe(false);
  });

  it("offers three learning options and only Short Notes links anywhere", () => {
    expect(LEARNING_OPTIONS.map((o) => o.label)).toEqual([
      "Short Notes",
      "Chapter-wise Quiz",
      "Overall Quiz",
    ]);
    const hrefs = LEARNING_OPTIONS.map((o) => optionHref("physics", o));
    expect(hrefs).toEqual(["/study/physics/notes", null, null]);
    expect(LEARNING_OPTIONS.filter((o) => o.status === "coming_soon")).toHaveLength(2);
  });

  it("builds chapter and file links", () => {
    expect(chapterHref("mathematics", "circles")).toBe("/study/mathematics/notes/circles");
    expect(notesFileHref("physics", "kinematics")).toBe(
      "/api/v1/study-notes/physics/kinematics/file",
    );
    expect(notesFileHref("physics", "kinematics", true)).toBe(
      "/api/v1/study-notes/physics/kinematics/file?download=1",
    );
  });

  it("finds previous and next chapters in reading order", () => {
    const chapters = [
      { slug: "c", order: 3 },
      { slug: "a", order: 1 },
      { slug: "b", order: 2 },
    ];
    expect(neighbours(chapters, "a")).toEqual({ index: 0, previous: null, next: chapters[2] });
    expect(neighbours(chapters, "b")).toMatchObject({
      previous: { slug: "a" },
      next: { slug: "c" },
    });
    expect(neighbours(chapters, "c")).toMatchObject({ previous: { slug: "b" }, next: null });
    expect(neighbours(chapters, "x")).toEqual({ index: -1, previous: null, next: null });
  });

  it("names downloads as AI drafts and formats sizes", () => {
    expect(downloadName("Physics", "physics/02-kinematics.pdf")).toBe(
      "EIE-JEE-Physics-02-kinematics-AI-draft.pdf",
    );
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(146_000)).toBe("143 KB");
    expect(formatBytes(3_250_000)).toBe("3.1 MB");
  });
});
