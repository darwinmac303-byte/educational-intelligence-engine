import "server-only";
import type { Database } from "@/lib/database.types";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { chapterCodeSchema, trackCodeSchema, versionCodeSchema } from "./schemas";
import {
  buildSyllabusTree,
  countSyllabus,
  type SubjectNode,
  type SyllabusCounts,
  type UnitRow,
} from "./syllabus-tree";

type SyllabusStatus = Database["public"]["Enums"]["syllabus_status"];

export type VersionSummary = {
  readonly code: string;
  readonly examCycle: string;
  readonly status: SyllabusStatus;
  readonly isCurrent: boolean;
  readonly confirmedOn: string | null;
  readonly knownGaps: readonly string[];
};

export type TrackSyllabusSummary = {
  readonly code: string;
  readonly name: string;
  readonly boardName: string;
  readonly versions: readonly VersionSummary[];
  /** Gaps that apply to the track as a whole, e.g. no syllabus collected yet. */
  readonly trackGaps: readonly string[];
};

export type SourceSummary = {
  readonly code: string;
  readonly kind: string;
  readonly title: string;
  readonly publisher: string;
  readonly url: string | null;
  readonly retrievedOn: string | null;
  readonly sha256: string | null;
};

export type Syllabus = {
  readonly track: { readonly code: string; readonly name: string };
  readonly version: VersionSummary & {
    readonly description: string | null;
    readonly notes: readonly string[];
  };
  readonly sources: readonly SourceSummary[];
  readonly counts: SyllabusCounts;
  readonly subjects: readonly SubjectNode[];
};

export const NO_SYLLABUS_GAP =
  "No syllabus version yet: the official documents for this track have not been collected.";

const VERSION_COLUMNS = "code, exam_cycle, status, is_current, confirmed_on, known_gaps";

function toVersion(v: {
  code: string;
  exam_cycle: string;
  status: SyllabusStatus;
  is_current: boolean;
  confirmed_on: string | null;
  known_gaps: string[];
}): VersionSummary {
  return {
    code: v.code,
    examCycle: v.exam_cycle,
    status: v.status,
    isCurrent: v.is_current,
    confirmedOn: v.confirmed_on,
    knownGaps: v.known_gaps,
  };
}

/** Every active track with its syllabus versions, current first. */
export async function listTrackSyllabi(
  client: UserClient,
): Promise<Result<TrackSyllabusSummary[]>> {
  const { data, error } = await client
    .from("exam_tracks")
    .select(
      `code, name, sort_order, education_boards!inner(name), syllabus_versions(${VERSION_COLUMNS})`,
    )
    .eq("is_active", true)
    .order("sort_order");
  if (error) {
    log("error", "curriculum.track_syllabi_failed", { code: error.code });
    return err("internal", "Could not load the curriculum.");
  }
  return ok(
    data.map((t) => {
      const versions = [...t.syllabus_versions]
        .sort((a, b) => Number(b.is_current) - Number(a.is_current) || b.code.localeCompare(a.code))
        .map(toVersion);
      return {
        code: t.code,
        name: t.name,
        boardName: t.education_boards.name,
        versions,
        trackGaps: versions.length === 0 ? [NO_SYLLABUS_GAP] : [],
      };
    }),
  );
}

/**
 * The full syllabus of one track: its current version, or the named one.
 */
export async function getTrackSyllabus(
  client: UserClient,
  rawTrack: unknown,
  rawVersion?: unknown,
): Promise<Result<Syllabus>> {
  const track = trackCodeSchema.safeParse(rawTrack);
  if (!track.success) return err("not_found", "Unknown exam track.");
  const version = rawVersion == null ? null : versionCodeSchema.safeParse(rawVersion);
  if (version && !version.success) return err("not_found", "Unknown syllabus version.");

  let query = client
    .from("syllabus_versions")
    .select(
      `id, description, notes, ${VERSION_COLUMNS},
       exam_tracks!inner(code, name),
       syllabus_version_sources(sources(code, kind, title, publisher, url, retrieved_on, sha256))`,
    )
    .eq("exam_tracks.code", track.data);
  query = version ? query.eq("code", version.data) : query.eq("is_current", true);
  const { data: v, error } = await query.maybeSingle();
  if (error) {
    log("error", "curriculum.version_failed", { code: error.code });
    return err("internal", "Could not load the syllabus.");
  }
  if (!v) {
    const tracks = await client
      .from("exam_tracks")
      .select("code")
      .eq("code", track.data)
      .maybeSingle();
    if (tracks.data && !version) return err("not_found", NO_SYLLABUS_GAP);
    return err("not_found", version ? "Unknown syllabus version." : "Unknown exam track.");
  }

  const { data: units, error: unitsError } = await client
    .from("syllabus_units")
    .select(
      `code, name, class_level, sort_order, source_page, source_section,
       sources(code),
       subjects!inner(code, name, sort_order),
       chapter_track_map(sort_order, weight, is_deleted_from_syllabus, source_page, source_section,
         sources(code),
         chapters!inner(id, code, name),
         topic_track_map!topic_track_map_chapter_map_fkey(sort_order, is_deleted_from_syllabus, topics!inner(code, name)))`,
    )
    .eq("version_id", v.id);
  if (unitsError) {
    log("error", "curriculum.units_failed", { code: unitsError.code });
    return err("internal", "Could not load the syllabus.");
  }

  const subjects = buildSyllabusTree(units satisfies UnitRow[]);
  return ok({
    track: { code: v.exam_tracks.code, name: v.exam_tracks.name },
    version: { ...toVersion(v), description: v.description, notes: v.notes },
    sources: v.syllabus_version_sources
      .map((link) => link.sources)
      .map((s) => ({
        code: s.code,
        kind: s.kind,
        title: s.title,
        publisher: s.publisher,
        url: s.url,
        retrievedOn: s.retrieved_on,
        sha256: s.sha256,
      }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    counts: countSyllabus(subjects),
    subjects,
  });
}

export type SubjectSummary = {
  readonly code: string;
  readonly name: string;
  /** Tracks whose syllabus versions include this subject. */
  readonly trackCodes: readonly string[];
};

/** Shared subjects, each listed once, with the tracks that use them. */
export async function listSubjects(client: UserClient): Promise<Result<SubjectSummary[]>> {
  const { data, error } = await client
    .from("subjects")
    .select(
      "code, name, sort_order, syllabus_units(syllabus_versions!inner(exam_tracks!inner(code, sort_order)))",
    )
    .order("sort_order");
  if (error) {
    log("error", "curriculum.subjects_failed", { code: error.code });
    return err("internal", "Could not load subjects.");
  }
  return ok(
    data.map((s) => {
      const tracks = new Map<string, number>();
      for (const u of s.syllabus_units) {
        const t = u.syllabus_versions.exam_tracks;
        tracks.set(t.code, t.sort_order);
      }
      return {
        code: s.code,
        name: s.name,
        trackCodes: [...tracks.entries()].sort((a, b) => a[1] - b[1]).map(([code]) => code),
      };
    }),
  );
}

export type ChapterDetail = {
  readonly code: string;
  readonly name: string;
  readonly subject: { readonly code: string; readonly name: string };
  readonly topics: readonly { readonly code: string; readonly name: string }[];
  /** Every syllabus version that maps this chapter. Sharing is explicit only. */
  readonly usedBy: readonly {
    readonly trackCode: string;
    readonly versionCode: string;
    readonly versionStatus: SyllabusStatus;
    readonly unitCode: string;
    readonly classLevel: string | null;
  }[];
};

export async function getChapter(
  client: UserClient,
  rawCode: unknown,
): Promise<Result<ChapterDetail>> {
  const code = chapterCodeSchema.safeParse(rawCode);
  if (!code.success) return err("not_found", "Unknown chapter.");
  const { data, error } = await client
    .from("chapters")
    .select(
      `code, name, subjects!inner(code, name), topics(code, name, sort_order),
       chapter_track_map(syllabus_units!inner(code, class_level),
         syllabus_versions!inner(code, status, exam_tracks!inner(code)))`,
    )
    .eq("code", code.data)
    .maybeSingle();
  if (error) {
    log("error", "curriculum.chapter_failed", { code: error.code });
    return err("internal", "Could not load the chapter.");
  }
  if (!data) return err("not_found", "Unknown chapter.");
  return ok({
    code: data.code,
    name: data.name,
    subject: { code: data.subjects.code, name: data.subjects.name },
    topics: [...data.topics]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((t) => ({ code: t.code, name: t.name })),
    usedBy: data.chapter_track_map.map((m) => ({
      trackCode: m.syllabus_versions.exam_tracks.code,
      versionCode: m.syllabus_versions.code,
      versionStatus: m.syllabus_versions.status,
      unitCode: m.syllabus_units.code,
      classLevel: m.syllabus_units.class_level,
    })),
  });
}
