import { describe, expect, it } from "vitest";
import { istDayKey, weekRhythm, weekStart } from "./week";

describe("weekly rhythm", () => {
  it("uses the IST calendar day", () => {
    // 20:00 UTC on 9 Dec is 01:30 IST on 10 Dec.
    expect(istDayKey(new Date("2026-12-09T20:00:00Z"))).toBe("2026-12-10");
    expect(istDayKey(new Date("2026-12-09T18:29:00Z"))).toBe("2026-12-09");
  });

  it("starts weeks on Monday 00:00 IST", () => {
    // Wednesday 9 Dec 2026, 12:00 IST.
    const start = weekStart(new Date("2026-12-09T06:30:00Z"));
    expect(start.toISOString()).toBe("2026-12-06T18:30:00.000Z"); // Mon 7 Dec 00:00 IST
    // Sunday 23:59 IST still belongs to the same week.
    expect(weekStart(new Date("2026-12-13T18:29:00Z")).toISOString()).toBe(start.toISOString());
    // Monday 00:00 IST starts the next one.
    expect(weekStart(new Date("2026-12-13T18:30:00Z")).toISOString()).toBe(
      "2026-12-13T18:30:00.000Z",
    );
  });

  it("counts distinct study days this week only", () => {
    const now = new Date("2026-12-10T06:30:00Z"); // Thu 10 Dec
    const r = weekRhythm(
      [
        new Date("2026-12-07T04:00:00Z"), // Mon
        new Date("2026-12-07T10:00:00Z"), // Mon again
        new Date("2026-12-09T20:00:00Z"), // Thu 01:30 IST
        new Date("2026-12-04T10:00:00Z"), // last week
        null,
      ],
      now,
      3,
    );
    expect(r.days.map((d) => d.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(r.days.filter((d) => d.studied).map((d) => d.label)).toEqual(["Mon", "Thu"]);
    expect(r.studiedDays).toBe(2);
    expect(r.targetMet).toBe(false);
    expect(r.days.find((d) => d.isToday)?.label).toBe("Thu");
    expect(r.days.filter((d) => d.isFuture).map((d) => d.label)).toEqual(["Fri", "Sat", "Sun"]);
  });

  it("clamps the target to 1–7 days", () => {
    const now = new Date("2026-12-10T06:30:00Z");
    expect(weekRhythm([], now, 0).target).toBe(1);
    expect(weekRhythm([], now, 12).target).toBe(7);
  });
});
