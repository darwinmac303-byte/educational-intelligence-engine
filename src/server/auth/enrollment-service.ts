import "server-only";
import { z } from "zod";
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

  // Insert first (never primary), so a failed insert cannot leave the
  // student without a primary track; then move the primary flag.
  const { data, error } = await client
    .from("student_track_enrollments")
    .insert({ track_id: trackId, target_year: targetYear ?? null, is_primary: false })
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

  if (isPrimary) {
    const { data: previous } = await client
      .from("student_track_enrollments")
      .select("id")
      .eq("is_primary", true)
      .maybeSingle();
    // Only one primary track per student (unique index): demote, then promote.
    const demote = await client
      .from("student_track_enrollments")
      .update({ is_primary: false })
      .eq("is_primary", true);
    const promote = demote.error
      ? demote
      : await client
          .from("student_track_enrollments")
          .update({ is_primary: true })
          .eq("id", data.id);
    if (promote.error) {
      if (previous) {
        await client
          .from("student_track_enrollments")
          .update({ is_primary: true })
          .eq("id", previous.id);
      }
      log("error", "enrollment.primary_failed", { code: promote.error.code });
      return err("internal", "Enrolled, but could not make this your main track.");
    }
  }
  return ok({ id: data.id });
}

const idSchema = z.uuid();
const targetYearSchema = z.coerce.number().int().min(2025).max(2100).nullable();

/**
 * Makes one of the caller's enrolments the current study context
 * (`is_primary`). RLS limits both updates to the caller's own rows; the
 * unique index allows one primary, so demote first, then promote, and put
 * the previous one back if the promotion fails.
 */
export async function setPrimaryEnrollment(
  client: UserClient,
  rawId: unknown,
): Promise<Result<{ id: string }>> {
  const id = idSchema.safeParse(rawId);
  if (!id.success) return err("not_found", "Exam not found.");
  const { data: target, error: findError } = await client
    .from("student_track_enrollments")
    .select("id, is_primary")
    .eq("id", id.data)
    .maybeSingle();
  if (findError) {
    log("error", "enrollment.primary_lookup_failed", { code: findError.code });
    return err("internal", "Could not switch your exam.");
  }
  if (!target) return err("not_found", "Exam not found.");
  if (target.is_primary) return ok({ id: target.id });

  const { data: previous } = await client
    .from("student_track_enrollments")
    .select("id")
    .eq("is_primary", true)
    .maybeSingle();
  const demote = await client
    .from("student_track_enrollments")
    .update({ is_primary: false })
    .eq("is_primary", true);
  const promote = demote.error
    ? demote
    : await client
        .from("student_track_enrollments")
        .update({ is_primary: true })
        .eq("id", target.id);
  if (promote.error) {
    if (previous)
      await client
        .from("student_track_enrollments")
        .update({ is_primary: true })
        .eq("id", previous.id);
    log("error", "enrollment.primary_failed", { code: promote.error.code });
    return err("internal", "Could not switch your exam.");
  }
  return ok({ id: target.id });
}

/** Changes the target exam year of one of the caller's enrolments (null clears it). */
export async function updateEnrollmentTargetYear(
  client: UserClient,
  rawId: unknown,
  rawYear: unknown,
): Promise<Result<{ id: string }>> {
  const id = idSchema.safeParse(rawId);
  if (!id.success) return err("not_found", "Exam not found.");
  const year = targetYearSchema.safeParse(rawYear === "" ? null : rawYear);
  if (!year.success)
    return err("invalid_input", "Choose a year from 2025.", {
      targetYear: "Choose a year from 2025.",
    });
  const { data, error } = await client
    .from("student_track_enrollments")
    .update({ target_year: year.data })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    log("error", "enrollment.year_failed", { code: error.code });
    return err("internal", "Could not save the target year.");
  }
  if (!data) return err("not_found", "Exam not found.");
  return ok({ id: data.id });
}
