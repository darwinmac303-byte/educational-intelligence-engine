import { describe, expect, it } from "vitest";
import { shortcutFor } from "./shortcuts";

const exam = { mode: "exam" as const, optionCount: 4, inTextField: false };
const practice = { mode: "practice" as const, optionCount: 4, inTextField: false };

describe("runner shortcuts", () => {
  it("chooses options by letter or digit within the option count", () => {
    expect(shortcutFor({ key: "b" }, exam)).toEqual({ kind: "choose", index: 1 });
    expect(shortcutFor({ key: "B" }, exam)).toEqual({ kind: "choose", index: 1 });
    expect(shortcutFor({ key: "4" }, exam)).toEqual({ kind: "choose", index: 3 });
    expect(shortcutFor({ key: "5" }, exam)).toBeNull();
  });

  it("does nothing while typing or with modifier keys", () => {
    expect(shortcutFor({ key: "s" }, { ...exam, inTextField: true })).toBeNull();
    expect(shortcutFor({ key: "c", ctrlKey: true }, exam)).toBeNull();
  });

  it("maps exam-only actions only in exams", () => {
    expect(shortcutFor({ key: "s" }, exam)).toEqual({ kind: "save_next" });
    expect(shortcutFor({ key: "m" }, exam)).toEqual({ kind: "mark_next" });
    expect(shortcutFor({ key: "x" }, exam)).toEqual({ kind: "clear" });
    // Letters that name an option always choose it.
    expect(shortcutFor({ key: "c" }, exam)).toEqual({ kind: "choose", index: 2 });
    expect(shortcutFor({ key: "s" }, practice)).toBeNull();
    expect(shortcutFor({ key: "Enter" }, practice)).toEqual({ kind: "check" });
    expect(shortcutFor({ key: "Enter" }, exam)).toBeNull();
  });

  it("navigates with N/P and arrows", () => {
    expect(shortcutFor({ key: "ArrowRight" }, practice)).toEqual({ kind: "next" });
    expect(shortcutFor({ key: "p" }, exam)).toEqual({ kind: "previous" });
  });
});
