/**
 * Loads a track's current syllabus from the LOCAL Supabase stack and builds
 * the classifier index. Scripts only. Uses the local stack's demo
 * service-role key (loopback URL enforced below): since ADR-033 visitors see
 * no exam track until one is active, so the anon key would find nothing.
 */
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import {
  buildIndex,
  type SyllabusEntry,
  type SyllabusIndex,
} from "../../src/server/engine/classify.ts";

function localDb() {
  const status = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
  const { API_URL, SERVICE_ROLE_KEY } = JSON.parse(status.slice(status.indexOf("{"))) as {
    API_URL: string;
    SERVICE_ROLE_KEY: string;
  };
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API_URL))
    throw new Error("Only the local Supabase stack is supported");
  return createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export async function localTrackIndexes(
  tracks: readonly string[],
): Promise<Record<string, SyllabusIndex>> {
  const db = localDb();
  const out: Record<string, SyllabusIndex> = {};
  for (const track of tracks) {
    const { data: v, error: vErr } = await db
      .from("syllabus_versions")
      .select("id, exam_tracks!inner(code)")
      .eq("exam_tracks.code", track)
      .eq("is_current", true)
      .maybeSingle();
    if (vErr) throw new Error(vErr.message);
    if (!v) throw new Error(`${track} has no current syllabus version in the local database`);
    const { data, error } = await db
      .from("topic_track_map")
      .select(
        "topics!topic_track_map_topic_id_chapter_id_fkey(code, name), chapter_track_map!topic_track_map_chapter_map_fkey(chapters!chapter_track_map_chapter_id_subject_id_fkey(code, name, subjects(code)), syllabus_units!chapter_track_map_unit_id_version_id_subject_id_fkey(name))",
      )
      .eq("version_id", (v as { id: string }).id);
    if (error) throw new Error(error.message);
    type Row = {
      topics: { code: string; name: string };
      chapter_track_map: {
        chapters: { code: string; name: string; subjects: { code: string } };
        syllabus_units: { name: string };
      };
    };
    const entries: SyllabusEntry[] = (data as unknown as Row[]).map((r) => ({
      subjectCode: r.chapter_track_map.chapters.subjects.code,
      chapterCode: r.chapter_track_map.chapters.code,
      chapterName: r.chapter_track_map.chapters.name,
      unitName: r.chapter_track_map.syllabus_units.name,
      topicCode: r.topics.code,
      topicText: r.topics.name,
    }));
    out[track] = buildIndex(entries);
  }
  return out;
}
