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

/** Active exam tracks. Each track is separate; nothing is shared implicitly. */
export async function listActiveTracks(client: UserClient): Promise<Result<ExamTrack[]>> {
  const { data, error } = await client
    .from("exam_tracks")
    .select("id, code, name, education_boards!inner(code, name)")
    .eq("is_active", true)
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
