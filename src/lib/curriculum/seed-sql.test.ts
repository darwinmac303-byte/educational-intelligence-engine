import { describe, expect, it } from "vitest";
import { buildCurriculumSeed, knownGaps, sqlText } from "./seed-sql";
import { syllabusMapSchema, type SyllabusMap } from "./syllabus-map";

const source = {
  id: "doc-1",
  title: "Syllabus 2027",
  publisher: "Example Board",
  exam_cycle: "2027",
  received_via: "owner_upload",
  url: "https://example.test/syllabus.pdf",
  retrieved_on: "2026-12-01",
  sha256: "a".repeat(64),
  pages: 3,
};

function map(overrides: Partial<SyllabusMap> = {}): SyllabusMap {
  return syllabusMapSchema.parse({
    map_id: "jee_main-2027",
    track: "jee_main",
    exam_cycle: "JEE (Main) 2027",
    synthetic: false,
    description: "Test map",
    status: "draft",
    sources: [source],
    subjects: [
      {
        id: "physics",
        name: "Physics",
        units: [
          {
            id: "jm-phy-u01",
            name: "Newton's laws",
            source: { source: "doc-1", page: 1, section: "Unit 1" },
            chapters: [
              {
                id: "jm-phy-u01-c1",
                name: "Newton's laws",
                source: { source: "doc-1", page: 1 },
                topics: [{ id: "t01", text: "Inertia; momentum" }],
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  });
}

describe("sqlText", () => {
  it("quotes and escapes", () => {
    expect(sqlText("it's")).toBe("'it''s'");
    expect(sqlText(null)).toBe("null");
    expect(() => sqlText("a\u0000b")).toThrow();
  });
});

describe("knownGaps", () => {
  it("flags draft status, unit-only mapping, missing classes and weights", () => {
    expect(knownGaps(map())).toEqual([
      "Draft: extracted from the official documents but not yet checked and confirmed by the owner.",
      "The official syllabus lists units only; each unit is mapped to one chapter.",
      "The official syllabus does not assign units to Class 11 or 12.",
      "No chapter weights recorded.",
    ]);
  });

  it("does not call a confirmed map a draft", () => {
    expect(knownGaps(map({ status: "confirmed" }))).not.toContain(
      "Draft: extracted from the official documents but not yet checked and confirmed by the owner.",
    );
  });
});

describe("buildCurriculumSeed", () => {
  const provenance = [{ file: "eval/syllabus/jee_main.yaml", sha256: "b".repeat(64) }];

  it("is deterministic and records provenance", () => {
    const a = buildCurriculumSeed([map()], provenance);
    expect(buildCurriculumSeed([map()], provenance)).toBe(a);
    expect(a).toContain(`eval/syllabus/jee_main.yaml  sha256 ${"b".repeat(64)}`);
  });

  it("loads the version with its own status under the right track", () => {
    const sql = buildCurriculumSeed([map()], provenance);
    expect(sql).toContain("'draft'::public.syllabus_status");
    expect(sql).toContain("where t.code = 'JEE_MAIN'");
    expect(sql).toContain("'Newton''s laws'");
    expect(sql).toContain("'jm-phy-u01-c1-t01'");
  });

  it("rejects a map that does not match the format", () => {
    expect(syllabusMapSchema.safeParse({ ...map(), track: "ssc" }).success).toBe(false);
  });
});
