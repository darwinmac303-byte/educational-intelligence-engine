import "server-only";
import { z } from "zod";
import { err, ok, type Result } from "@/lib/result";
import { analyseTrack, type ResponseEvent, type WeaknessReport } from "@/server/engine";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

const trackSchema = z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]);

/** One of the student's own answers, for activity views (week, mistakes, chapter history). */
export type StudyEvent = {
  readonly questionId: string;
  readonly attemptId: string;
  readonly mode: "practice" | "exam";
  readonly subjectCode: string;
  readonly chapterCode: string;
  readonly chapterName: string;
  readonly answeredAt: string | null;
  /** null: shown in a closed test but not answered. */
  readonly isCorrect: boolean | null;
};

export type TrackActivity = {
  readonly report: WeaknessReport;
  readonly events: readonly StudyEvent[];
};

/**
 * The signed-in student's analysis and answer events for one track, from
 * their own responses only (two RPCs, one request). Home, Chapter, Progress
 * and the Result's chapter rows all read this, so they always agree.
 *
 * `chapters` limits the analysis to those chapters (a CBSE context is one
 * class): the same engine runs on that subset only, so sessions and
 * comparisons never include another class.
 */
export async function getTrackActivity(
  client: UserClient,
  track: string,
  chapters?: ReadonlySet<string>,
): Promise<Result<TrackActivity>> {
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
  const responseEvents: ResponseEvent[] = (events.data ?? [])
    .filter((e) => !chapters || chapters.has(e.chapter_code))
    .map((e) => ({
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
    }));
  const report = analyseTrack(
    parsed.data,
    responseEvents,
    (windows.data ?? []).map((w) => ({
      attemptId: w.attempt_id,
      mode: w.mode,
      trackCode: parsed.data,
      startedAt: new Date(w.started_at),
      endedAt: w.ended_at ? new Date(w.ended_at) : null,
    })),
  );
  return ok({
    report,
    events: responseEvents.map((e) => ({
      questionId: e.questionId,
      attemptId: e.attemptId,
      mode: e.mode,
      subjectCode: e.subjectCode,
      chapterCode: e.chapterCode,
      chapterName: e.chapterName,
      answeredAt: e.answeredAt ? e.answeredAt.toISOString() : null,
      isCorrect: e.isCorrect,
    })),
  });
}

/** The signed-in student's weakness analysis for one track, from their own responses only. */
export async function getTrackAnalysis(
  client: UserClient,
  track: string,
): Promise<Result<WeaknessReport>> {
  const activity = await getTrackActivity(client, track);
  return activity.ok ? ok(activity.value.report) : activity;
}
