import "server-only";
import { cache } from "react";
import { unitInContext, type StudyContext } from "@/lib/student/contexts";
import { readableName } from "@/lib/student/format";
import { err, ok, type Result } from "@/lib/result";
import { getTrackSyllabus } from "@/server/curriculum";
import type { UserClient } from "@/server/supabase/types";

export type ContextChapter = {
  readonly code: string;
  readonly name: string;
  readonly subjectCode: string;
  readonly subjectName: string;
  readonly unitName: string;
  readonly topics: readonly { readonly code: string; readonly name: string }[];
  readonly href: string;
};

export type ContextUnit = {
  readonly code: string;
  readonly name: string;
  readonly chapters: readonly ContextChapter[];
};

export type ContextSubject = {
  readonly code: string;
  readonly name: string;
  readonly href: string;
  readonly units: readonly ContextUnit[];
  readonly chapterCount: number;
};

export type ContextSyllabus = {
  readonly versionCode: string;
  readonly versionStatus: string;
  readonly examCycle: string;
  readonly knownGaps: readonly string[];
  readonly subjects: readonly ContextSubject[];
  readonly chapters: readonly ContextChapter[];
};

const loadSyllabus = cache((client: UserClient, track: string) => getTrackSyllabus(client, track));

/**
 * The current version of the context's syllabus, limited to the context
 * (for CBSE, the class in the profile). Chapters are never borrowed from
 * another track: each track's syllabus maps its own chapters.
 */
export async function getContextSyllabus(
  client: UserClient,
  context: StudyContext,
): Promise<Result<ContextSyllabus>> {
  const syllabus = await loadSyllabus(client, context.trackCode);
  if (!syllabus.ok)
    return syllabus.error.code === "not_found"
      ? err("not_found", syllabus.error.message)
      : syllabus;
  const subjects: ContextSubject[] = [];
  for (const s of syllabus.value.subjects) {
    const units: ContextUnit[] = [];
    for (const group of s.classes) {
      if (!unitInContext(context, group.classLevel)) continue;
      for (const u of group.units) {
        const chapters = u.chapters
          .filter((c) => !c.deletedFromSyllabus)
          .map((c) => ({
            code: c.code,
            name: readableName(c.name),
            subjectCode: s.code,
            subjectName: s.name,
            unitName: readableName(u.name),
            topics: c.topics,
            href: `/learn/${context.slug}/${s.code}/${c.code}`,
          }));
        if (chapters.length > 0) units.push({ code: u.code, name: readableName(u.name), chapters });
      }
    }
    if (units.length > 0)
      subjects.push({
        code: s.code,
        name: s.name,
        href: `/learn/${context.slug}/${s.code}`,
        units,
        chapterCount: units.reduce((n, u) => n + u.chapters.length, 0),
      });
  }
  return ok({
    versionCode: syllabus.value.version.code,
    versionStatus: syllabus.value.version.status,
    examCycle: syllabus.value.version.examCycle,
    knownGaps: syllabus.value.version.knownGaps,
    subjects,
    chapters: subjects.flatMap((s) => s.units.flatMap((u) => u.chapters)),
  });
}
