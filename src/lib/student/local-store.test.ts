import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  clearLocalData,
  isBookmarked,
  readBookmarks,
  readPrefs,
  readReports,
  saveReport,
  savePrefs,
  toggleBookmark,
  type KeyValueStore,
} from "./local-store";

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const bm = {
  attemptQuestionId: "aq1",
  attemptId: "a1",
  position: 3,
  title: "Physics practice",
  excerpt: "A ball is thrown…",
  savedAt: "2026-12-09T10:00:00.000Z",
};

describe("device-local student data", () => {
  it("toggles bookmarks", () => {
    const s = memory();
    expect(toggleBookmark(s, bm)).toBe(true);
    expect(isBookmarked(s, "aq1")).toBe(true);
    expect(toggleBookmark(s, bm)).toBe(false);
    expect(readBookmarks(s)).toEqual([]);
  });

  it("drops malformed stored entries", () => {
    const s = memory();
    s.setItem("eie:bookmarks", JSON.stringify([bm, { attemptQuestionId: 5 }, "x"]));
    expect(readBookmarks(s)).toEqual([bm]);
    s.setItem("eie:bookmarks", "{not json");
    expect(readBookmarks(s)).toEqual([]);
  });

  it("validates reports", () => {
    const s = memory();
    const report = {
      attemptQuestionId: "aq1",
      attemptId: "a1",
      reason: "typo" as const,
      note: "",
      savedAt: "x",
    };
    expect(saveReport(s, report)).toBe(true);
    expect(saveReport(s, { ...report, note: "n".repeat(501) })).toBe(false);
    expect(readReports(s)).toHaveLength(1);
  });

  it("reads defaults and saves valid preferences only", () => {
    const s = memory();
    expect(readPrefs(s)).toEqual(DEFAULT_PREFS);
    expect(savePrefs(s, { ...DEFAULT_PREFS, weeklyTarget: 9 })).toBe(false);
    expect(savePrefs(s, { ...DEFAULT_PREFS, weeklyTarget: 6 })).toBe(true);
    expect(readPrefs(s).weeklyTarget).toBe(6);
  });

  it("clears everything", () => {
    const s = memory();
    toggleBookmark(s, bm);
    savePrefs(s, DEFAULT_PREFS);
    clearLocalData(s);
    expect(s.data.size).toBe(0);
  });
});
