import { describe, expect, it } from "vitest";
import { anonClient, integrationEnabled } from "@/test/local-supabase";
import {
  getChapter,
  getTrackSyllabus,
  listSubjects,
  listTrackSyllabi,
  NO_SYLLABUS_GAP,
} from "./index";

describe.skipIf(!integrationEnabled)("curriculum services against local Supabase (seeded)", () => {
  it("lists every track with its versions and flags JEE Advanced as not collected", async () => {
    const result = await listTrackSyllabi(anonClient());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byCode = Object.fromEntries(result.value.map((t) => [t.code, t]));
    expect(Object.keys(byCode)).toEqual(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]);
    expect(byCode.JEE_ADV?.versions).toEqual([]);
    expect(byCode.JEE_ADV?.trackGaps).toEqual([NO_SYLLABUS_GAP]);
    expect(byCode.CBSE?.versions[0]).toMatchObject({
      code: "cbse-2026-27",
      status: "draft",
      isCurrent: true,
    });
  });

  it("returns the CBSE tree grouped by class with source references", async () => {
    const result = await getTrackSyllabus(anonClient(), "CBSE");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const s = result.value;
    expect(s.counts).toEqual({ units: 59, chapters: 105, topics: 151 });
    expect(s.subjects.map((x) => x.code)).toEqual([
      "physics",
      "chemistry",
      "mathematics",
      "biology",
    ]);
    for (const subject of s.subjects) {
      expect(subject.classes.map((c) => c.classLevel)).toEqual(["11", "12"]);
    }
    const firstChapter = s.subjects[0]?.classes[0]?.units[0]?.chapters[0];
    expect(firstChapter).toMatchObject({ code: "cbse-phy-11-c01", name: "Units and Measurements" });
    expect(firstChapter?.source).toMatchObject({ code: "cbse27-physics", page: 3 });
    expect(s.sources.map((x) => x.code)).toEqual([
      "cbse27-biology",
      "cbse27-chemistry",
      "cbse27-maths",
      "cbse27-physics",
    ]);
    expect(s.version.knownGaps.length).toBeGreaterThan(0);
  });

  it("keeps JEE Main and NEET separate, with units not assigned to a class", async () => {
    const jee = await getTrackSyllabus(anonClient(), "JEE_MAIN");
    const neet = await getTrackSyllabus(anonClient(), "NEET_UG");
    expect(jee.ok && jee.value.counts).toEqual({ units: 54, chapters: 54, topics: 148 });
    expect(neet.ok && neet.value.counts).toEqual({ units: 50, chapters: 50, topics: 165 });
    expect(jee.ok && jee.value.subjects.flatMap((s) => s.classes.map((c) => c.classLevel))).toEqual(
      [null, null, null],
    );
  });

  it("returns not_found for unknown tracks and versions, and explains a missing syllabus", async () => {
    const adv = await getTrackSyllabus(anonClient(), "JEE_ADV");
    expect(adv.ok ? null : adv.error).toEqual({ code: "not_found", message: NO_SYLLABUS_GAP });
    for (const [track, version] of [
      ["NOPE", null],
      ["cbse", null],
      ["CBSE", "cbse-1999"],
      ["CBSE", "../etc"],
    ] as const) {
      const r = await getTrackSyllabus(anonClient(), track, version);
      expect(r.ok ? "ok" : r.error.code).toBe("not_found");
    }
  });

  it("lists each shared subject once with the tracks that use it", async () => {
    const result = await listSubjects(anonClient());
    expect(result.ok && result.value).toEqual([
      { code: "physics", name: "Physics", trackCodes: ["CBSE", "JEE_MAIN", "NEET_UG"] },
      { code: "chemistry", name: "Chemistry", trackCodes: ["CBSE", "JEE_MAIN", "NEET_UG"] },
      { code: "mathematics", name: "Mathematics", trackCodes: ["CBSE", "JEE_MAIN"] },
      { code: "biology", name: "Biology", trackCodes: ["CBSE", "NEET_UG"] },
    ]);
  });

  it("shows a chapter with its topics and the syllabus that maps it", async () => {
    const result = await getChapter(anonClient(), "jm-mat-u01-c1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.subject.code).toBe("mathematics");
    expect(result.value.topics).toHaveLength(1);
    expect(result.value.usedBy).toEqual([
      {
        trackCode: "JEE_MAIN",
        versionCode: "jee_main-2027",
        versionStatus: "draft",
        unitCode: "jm-mat-u01",
        classLevel: null,
      },
    ]);
    const missing = await getChapter(anonClient(), "no-such-chapter");
    expect(missing.ok ? "ok" : missing.error.code).toBe("not_found");
  });
});
