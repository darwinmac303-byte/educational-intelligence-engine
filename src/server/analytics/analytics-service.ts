import "server-only";
import { z } from "zod";
import { err, ok, type Result } from "@/lib/result";
import { analyseTrack, type WeaknessReport } from "@/server/engine";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

const trackSchema = z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]);

/** The signed-in student's weakness analysis for one track, from their own responses only. */
export async function getTrackAnalysis(
  client: UserClient,
  track: string,
): Promise<Result<WeaknessReport>> {
  const parsed = trackSchema.safeParse(track);
  if (!parsed.success) return err("not_found", "Unknown track.");
  const [events, windows] = await Promise.all([
    client.rpc("my_response_events", { p_track: parsed.data }),
    client.rpc("my_attempt_windows", { p_track: parsed.data }),
  ]);
  const error = events.error ?? windows.error;
  if (error) {
    log("error", "analytics.load_failed", { code: error.code });
    return err("internal", "Could not load your analysis.");
  }
  const report = analyseTrack(
    parsed.data,
    (events.data ?? []).map((e) => ({
      questionId: e.question_id,
      attemptId: e.attempt_id,
      mode: e.mode,
      trackCode: parsed.data,
      subjectCode: e.subject_code,
      chapterCode: e.chapter_code,
      chapterName: e.chapter_name,
      answeredAt: e.answered_at ? new Date(e.answered_at) : null,
      isCorrect: e.is_correct,
      difficulty: e.difficulty,
    })),
    (windows.data ?? []).map((w) => ({
      attemptId: w.attempt_id,
      mode: w.mode,
      trackCode: parsed.data,
      startedAt: new Date(w.started_at),
      endedAt: w.ended_at ? new Date(w.ended_at) : null,
    })),
  );
  return ok(report);
}
