import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { enrollmentSchema, fieldErrors } from "./schemas";

export type Enrollment = {
  readonly id: string;
  readonly trackId: string;
  readonly trackCode: string;
  readonly trackName: string;
  readonly targetYear: number | null;
  readonly isPrimary: boolean;
};

/** The caller's own exam-track enrolments, primary first. */
export async function listOwnEnrollments(client: UserClient): Promise<Result<Enrollment[]>> {
  const { data, error } = await client
    .from("student_track_enrollments")
    .select("id, track_id, target_year, is_primary, exam_tracks!inner(code, name, sort_order)")
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) {
    log("error", "enrollment.list_failed", { code: error.code });
    return err("internal", "Could not load your exam tracks.");
  }
  return ok(
    data.map((row) => ({
      id: row.id,
      trackId: row.track_id,
      trackCode: row.exam_tracks.code,
      trackName: row.exam_tracks.name,
      targetYear: row.target_year,
      isPrimary: row.is_primary,
    })),
  );
}

/** Enrols the caller in a track. The database sets user_id from the session. */
export async function enrollInTrack(
  client: UserClient,
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = enrollmentSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const { trackId, targetYear, isPrimary } = parsed.data;

  if (isPrimary) {
    // Only one primary track per student (unique index); demote the old one first.
    const { error: demoteError } = await client
      .from("student_track_enrollments")
      .update({ is_primary: false })
      .eq("is_primary", true);
    if (demoteError) {
      log("error", "enrollment.demote_failed", { code: demoteError.code });
      return err("internal", "Could not save your exam track.");
    }
  }

  const { data, error } = await client
    .from("student_track_enrollments")
    .insert({ track_id: trackId, target_year: targetYear ?? null, is_primary: isPrimary })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return err("conflict", "You are already enrolled in this track.");
    // RLS rejects inactive or unknown tracks (42501) and FK failures (23503).
    if (error.code === "42501" || error.code === "23503") {
      return err("invalid_input", "That exam track is not available.", {
        trackId: "Choose an exam track.",
      });
    }
    log("error", "enrollment.insert_failed", { code: error.code });
    return err("internal", "Could not save your exam track.");
  }
  return ok({ id: data.id });
}
