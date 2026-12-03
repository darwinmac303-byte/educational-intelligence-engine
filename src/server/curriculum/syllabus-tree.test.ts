import { describe, expect, it } from "vitest";
import { buildSyllabusTree, countSyllabus, type UnitRow } from "./syllabus-tree";

const physics = { code: "physics", name: "Physics", sort_order: 1 };
const chemistry = { code: "chemistry", name: "Chemistry", sort_order: 2 };

function unit(partial: Partial<UnitRow> & Pick<UnitRow, "code" | "subjects">): UnitRow {
  return {
    name: partial.code.toUpperCase(),
    class_level: null,
    sort_order: 1,
    source_page: null,
    source_section: null,
    sources: null,
    chapter_track_map: [],
    ...partial,
  };
}

function chapterMap(code: string, sort: number, topics: [string, number, boolean?][] = []) {
  return {
    sort_order: sort,
    weight: null,
    is_deleted_from_syllabus: false,
    source_page: 3,
    source_section: "Unit 1",
    sources: { code: "src-a" },
    chapters: { id: `id-${code}`, code, name: code },
    topic_track_map: topics.map(([t, s, deleted]) => ({
      sort_order: s,
      is_deleted_from_syllabus: deleted ?? false,
      topics: { code: t, name: t },
    })),
  };
}

describe("buildSyllabusTree", () => {
  it("orders subjects, classes, units, chapters and topics", () => {
    const tree = buildSyllabusTree([
      unit({ code: "c-u1", subjects: chemistry, class_level: "11" }),
      unit({
        code: "p-u2",
        subjects: physics,
        class_level: "12",
        sort_order: 1,
        chapter_track_map: [
          chapterMap("ch-b", 2),
          chapterMap("ch-a", 1, [
            ["t2", 2],
            ["t1", 1],
          ]),
        ],
      }),
      unit({ code: "p-u1b", subjects: physics, class_level: "11", sort_order: 2 }),
      unit({ code: "p-u1a", subjects: physics, class_level: "11", sort_order: 1 }),
      unit({ code: "p-none", subjects: physics, class_level: null }),
    ]);

    expect(tree.map((s) => s.code)).toEqual(["physics", "chemistry"]);
    const [phy] = tree;
    expect(phy?.classes.map((c) => c.classLevel)).toEqual(["11", "12", null]);
    expect(phy?.classes[0]?.units.map((u) => u.code)).toEqual(["p-u1a", "p-u1b"]);
    const u2 = phy?.classes[1]?.units[0];
    expect(u2?.chapters.map((c) => c.code)).toEqual(["ch-a", "ch-b"]);
    expect(u2?.chapters[0]?.topics.map((t) => t.code)).toEqual(["t1", "t2"]);
    expect(u2?.chapters[0]?.source).toEqual({ code: "src-a", page: 3, section: "Unit 1" });
  });

  it("drops topics removed from the syllabus but keeps the chapter flag", () => {
    const tree = buildSyllabusTree([
      unit({
        code: "u",
        subjects: physics,
        chapter_track_map: [
          chapterMap("ch", 1, [
            ["kept", 1],
            ["gone", 2, true],
          ]),
        ],
      }),
    ]);
    expect(tree[0]?.classes[0]?.units[0]?.chapters[0]?.topics.map((t) => t.code)).toEqual(["kept"]);
  });

  it("counts units, chapters and topics", () => {
    const tree = buildSyllabusTree([
      unit({ code: "u1", subjects: physics, chapter_track_map: [chapterMap("a", 1, [["t", 1]])] }),
      unit({
        code: "u2",
        subjects: chemistry,
        chapter_track_map: [chapterMap("b", 1), chapterMap("c", 2)],
      }),
    ]);
    expect(countSyllabus(tree)).toEqual({ units: 2, chapters: 3, topics: 1 });
    expect(countSyllabus([])).toEqual({ units: 0, chapters: 0, topics: 0 });
  });
});
