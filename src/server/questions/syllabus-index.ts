import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { buildIndex, type SyllabusEntry, type SyllabusIndex } from "@/server/engine";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

export type TrackSyllabusIndex = {
  readonly versionId: string;
  readonly index: SyllabusIndex;
  /** topic code → topic id, for topics in this version only. */
  readonly topicIds: ReadonlyMap<string, string>;
};

// One index per syllabus version. Confirmed versions are frozen; drafts can
// change, so entries expire.
const cache = new Map<string, { at: number; value: TrackSyllabusIndex }>();
const TTL_MS = 5 * 60 * 1000;

/** The classifier index for a track's current syllabus version. */
export async function loadTrackIndex(
  client: UserClient,
  trackCode: string,
): Promise<Result<TrackSyllabusIndex>> {
  const { data: version, error: vErr } = await client
    .from("syllabus_versions")
    .select("id, exam_tracks!inner(code)")
    .eq("exam_tracks.code", trackCode)
    .eq("is_current", true)
    .maybeSingle();
  if (vErr) {
    log("error", "syllabus_index.version_failed", { trackCode, code: vErr.code });
    return err("internal", "Could not load the syllabus.");
  }
  if (!version) return err("not_found", `${trackCode} has no current syllabus version.`);

  const hit = cache.get(version.id);
  if (hit && Date.now() - hit.at < TTL_MS) return ok(hit.value);

  const { data, error } = await client
    .from("topic_track_map")
    .select(
      "topics!topic_track_map_topic_id_chapter_id_fkey(id, code, name), chapter_track_map!topic_track_map_chapter_map_fkey(chapters!chapter_track_map_chapter_id_subject_id_fkey(code, name, subjects(code)), syllabus_units!chapter_track_map_unit_id_version_id_subject_id_fkey(name))",
    )
    .eq("version_id", version.id);
  if (error) {
    log("error", "syllabus_index.topics_failed", { trackCode, code: error.code });
    return err("internal", "Could not load the syllabus.");
  }

  const entries: SyllabusEntry[] = [];
  const topicIds = new Map<string, string>();
  for (const row of data) {
    const topic = row.topics;
    const cm = row.chapter_track_map;
    if (!topic || !cm?.chapters?.subjects || !cm.syllabus_units) continue;
    topicIds.set(topic.code, topic.id);
    entries.push({
      subjectCode: cm.chapters.subjects.code,
      chapterCode: cm.chapters.code,
      chapterName: cm.chapters.name,
      unitName: cm.syllabus_units.name,
      topicCode: topic.code,
      topicText: topic.name,
    });
  }
  const value = { versionId: version.id, index: buildIndex(entries), topicIds };
  cache.set(version.id, { at: Date.now(), value });
  return ok(value);
}
