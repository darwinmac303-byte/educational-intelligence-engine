import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  anonClient,
  createSignedInUser,
  deleteUser,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { getChapter, getTrackSyllabus, listSubjects, listTrackSyllabi } from "./index";

// ADR-033: no track is active, so these read as a synthetic account, which
// sees the internal tracks; visitors see none and JEE Advanced is planned.
describe.skipIf(!integrationEnabled)("curriculum services against local Supabase (seeded)", () => {
  let user: TestUser;
  const client = () => user.client;
  beforeAll(async () => {
    user = await createSignedInUser("Curriculum reader");
  });
  afterAll(async () => {
    await deleteUser(user.id);
  });

  it("shows visitors no track while none is active", async () => {
    const result = await listTrackSyllabi(anonClient());
    expect(result.ok && result.value).toEqual([]);
  });

  it("lists the internal tracks with their versions to a synthetic account", async () => {
    const result = await listTrackSyllabi(client());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byCode = Object.fromEntries(result.value.map((t) => [t.code, t]));
    expect(Object.keys(byCode)).toEqual(["CBSE", "JEE_MAIN", "NEET_UG"]);
    expect(byCode.CBSE?.versions[0]).toMatchObject({
      code: "cbse-2026-27",
      status: "draft",
      isCurrent: true,
    });
  });

  it("returns the CBSE tree grouped by class with source references", async () => {
    const result = await getTrackSyllabus(client(), "CBSE");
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
    const jee = await getTrackSyllabus(client(), "JEE_MAIN");
    const neet = await getTrackSyllabus(client(), "NEET_UG");
    expect(jee.ok && jee.value.counts).toEqual({ units: 54, chapters: 54, topics: 148 });
    expect(neet.ok && neet.value.counts).toEqual({ units: 50, chapters: 50, topics: 165 });
    expect(jee.ok && jee.value.subjects.flatMap((s) => s.classes.map((c) => c.classLevel))).toEqual(
      [null, null, null],
    );
  });

  it("returns not_found for unknown and planned tracks and unknown versions", async () => {
    for (const [track, version] of [
      ["JEE_ADV", null],
      ["NOPE", null],
      ["cbse", null],
      ["CBSE", "cbse-1999"],
      ["CBSE", "../etc"],
    ] as const) {
      const r = await getTrackSyllabus(client(), track, version);
      expect(r.ok ? "ok" : r.error.code).toBe("not_found");
    }
  });

  it("lists each shared subject once with the tracks that use it", async () => {
    const result = await listSubjects(client());
    expect(result.ok && result.value).toEqual([
      { code: "physics", name: "Physics", trackCodes: ["CBSE", "JEE_MAIN", "NEET_UG"] },
      { code: "chemistry", name: "Chemistry", trackCodes: ["CBSE", "JEE_MAIN", "NEET_UG"] },
      { code: "mathematics", name: "Mathematics", trackCodes: ["CBSE", "JEE_MAIN"] },
      { code: "biology", name: "Biology", trackCodes: ["CBSE", "NEET_UG"] },
    ]);
  });

  it("shows a chapter with its topics and the syllabus that maps it", async () => {
    const result = await getChapter(client(), "jm-mat-u01-c1");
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
    const missing = await getChapter(client(), "no-such-chapter");
    expect(missing.ok ? "ok" : missing.error.code).toBe("not_found");
  });
});
