import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatDate,
  formatDuration,
  keyText,
  markingText,
  percent,
  plural,
  responseText,
} from "./format";

describe("student formatting", () => {
  it("labels unofficial marking", () => {
    expect(markingText({ correct: 4, incorrect: -1, unanswered: 0, official: true })).toBe(
      "+4 correct, -1 wrong, 0 unanswered",
    );
    expect(markingText({ correct: 1, incorrect: 0, unanswered: 0, official: false })).toMatch(
      /unofficial practice marking/,
    );
  });

  it("renders answer keys of each type, and nothing for unknown shapes", () => {
    expect(keyText({ type: "mcq_single", correct: "B" })).toBe("Option B");
    expect(keyText({ type: "mcq_multi", correct: ["A", "C"] })).toBe("Options A, C");
    expect(keyText({ type: "numeric", value: 9.8, unit: "m/s^2" })).toBe("9.8 m/s^2");
    expect(keyText({ type: "integer", value: 3 })).toBe("3");
    expect(keyText(null)).toBe("");
    expect(keyText({ type: "mystery" })).toBe("");
  });

  it("renders the student's answer", () => {
    expect(responseText(["A"], "")).toBe("Option A");
    expect(responseText([], " 12 ")).toBe("12");
    expect(responseText([], "")).toBe("");
  });

  it("formats clocks and durations", () => {
    expect(formatClock(65_000)).toBe("01:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatDuration(44_600)).toBe("45 s");
    expect(formatDuration(125_000)).toBe("2 min 05 s");
    expect(formatDuration(4_200_000)).toBe("1 h 10 min");
  });

  it("formats dates in IST", () => {
    expect(formatDate("2026-12-09T20:00:00Z")).toMatch(/10 Dec 2026/);
  });

  it("computes percentages and plurals honestly", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBeNull();
    expect(plural(1, "answer")).toBe("1 answer");
    expect(plural(2, "answer")).toBe("2 answers");
  });
});

describe("readable names", () => {
  it("puts all-capital names in sentence case and leaves others alone", async () => {
    const { readableName } = await import("./format");
    expect(readableName("REDOX REACTIONS AND ELECTROCHEMISTRY")).toBe(
      "Redox reactions and electrochemistry",
    );
    expect(readableName("Laws of Motion")).toBe("Laws of Motion");
    expect(readableName("DNA")).toBe("DNA");
  });
});
