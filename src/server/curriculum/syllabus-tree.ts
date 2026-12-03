/**
 * Pure shaping of syllabus rows into the Track → Class → Subject → Unit →
 * Chapter → Topic tree. Kept free of I/O so it is unit-tested directly.
 */

export type TopicNode = { readonly code: string; readonly name: string };

export type ChapterNode = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly weight: number | null;
  readonly deletedFromSyllabus: boolean;
  readonly source: SourceRef | null;
  readonly topics: readonly TopicNode[];
};

export type SourceRef = {
  readonly code: string;
  readonly page: number | null;
  readonly section: string | null;
};

export type UnitNode = {
  readonly code: string;
  readonly name: string;
  readonly source: SourceRef | null;
  readonly chapters: readonly ChapterNode[];
};

export type ClassGroup = {
  /** "11", "12", … or null when the official syllabus assigns no class. */
  readonly classLevel: string | null;
  readonly units: readonly UnitNode[];
};

export type SubjectNode = {
  readonly code: string;
  readonly name: string;
  readonly classes: readonly ClassGroup[];
};

export type UnitRow = {
  code: string;
  name: string;
  class_level: string | null;
  sort_order: number;
  source_page: number | null;
  source_section: string | null;
  sources: { code: string } | null;
  subjects: { code: string; name: string; sort_order: number };
  chapter_track_map: {
    sort_order: number;
    weight: number | null;
    is_deleted_from_syllabus: boolean;
    source_page: number | null;
    source_section: string | null;
    sources: { code: string } | null;
    chapters: { id: string; code: string; name: string };
    topic_track_map: {
      sort_order: number;
      is_deleted_from_syllabus: boolean;
      topics: { code: string; name: string };
    }[];
  }[];
};

const CLASS_ORDER = ["9", "10", "11", "12", "dropper"];
const classRank = (level: string | null) =>
  level === null ? CLASS_ORDER.length : CLASS_ORDER.indexOf(level);

function sourceRef(
  source: { code: string } | null,
  page: number | null,
  section: string | null,
): SourceRef | null {
  return source ? { code: source.code, page, section } : null;
}

export function buildSyllabusTree(rows: readonly UnitRow[]): SubjectNode[] {
  const bySubject = new Map<string, { subject: UnitRow["subjects"]; units: UnitRow[] }>();
  for (const row of rows) {
    const entry = bySubject.get(row.subjects.code) ?? { subject: row.subjects, units: [] };
    entry.units.push(row);
    bySubject.set(row.subjects.code, entry);
  }

  return [...bySubject.values()]
    .sort(
      (a, b) =>
        a.subject.sort_order - b.subject.sort_order || a.subject.code.localeCompare(b.subject.code),
    )
    .map(({ subject, units }) => {
      const byClass = new Map<string | null, UnitRow[]>();
      for (const unit of units) {
        const list = byClass.get(unit.class_level) ?? [];
        list.push(unit);
        byClass.set(unit.class_level, list);
      }
      const classes = [...byClass.entries()]
        .sort(([a], [b]) => classRank(a) - classRank(b))
        .map(([classLevel, list]) => ({
          classLevel,
          units: [...list]
            .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
            .map((unit): UnitNode => ({
              code: unit.code,
              name: unit.name,
              source: sourceRef(unit.sources, unit.source_page, unit.source_section),
              chapters: [...unit.chapter_track_map]
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((m): ChapterNode => ({
                  id: m.chapters.id,
                  code: m.chapters.code,
                  name: m.chapters.name,
                  weight: m.weight,
                  deletedFromSyllabus: m.is_deleted_from_syllabus,
                  source: sourceRef(m.sources, m.source_page, m.source_section),
                  topics: [...m.topic_track_map]
                    .filter((t) => !t.is_deleted_from_syllabus)
                    .sort((a, b) => a.sort_order - b.sort_order)
                    .map((t) => ({ code: t.topics.code, name: t.topics.name })),
                })),
            })),
        }));
      return { code: subject.code, name: subject.name, classes };
    });
}

export type SyllabusCounts = { units: number; chapters: number; topics: number };

export function countSyllabus(subjects: readonly SubjectNode[]): SyllabusCounts {
  let units = 0;
  let chapters = 0;
  let topics = 0;
  for (const s of subjects)
    for (const c of s.classes)
      for (const u of c.units) {
        units += 1;
        for (const ch of u.chapters) {
          chapters += 1;
          topics += ch.topics.length;
        }
      }
  return { units, chapters, topics };
}
