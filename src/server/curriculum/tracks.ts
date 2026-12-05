import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

export type ExamTrack = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly boardCode: string;
  readonly boardName: string;
};

/**
 * Exam tracks open to the caller. RLS decides (ADR-033): everyone sees
 * `active` tracks; `internal` and `beta` ones only staff and synthetic
 * accounts. Each track is separate; nothing is shared implicitly.
 */
export async function listActiveTracks(client: UserClient): Promise<Result<ExamTrack[]>> {
  const { data, error } = await client
    .from("exam_tracks")
    .select("id, code, name, education_boards!inner(code, name)")
    .order("sort_order");
  if (error) {
    log("error", "curriculum.tracks_failed", { code: error.code });
    return err("internal", "Could not load exam tracks.");
  }
  return ok(
    data.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      boardCode: row.education_boards.code,
      boardName: row.education_boards.name,
    })),
  );
}
