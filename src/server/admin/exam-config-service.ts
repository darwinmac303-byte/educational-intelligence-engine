import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { requireStaff } from "@/server/authz";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import {
  configIdSchema,
  draftInputSchema,
  examConfigurationsSchema,
  statusChangeSchema,
  trackCodeSchema,
  type ExamConfigurations,
} from "./exam-config-schemas";

/**
 * Exam configuration management (ADR-033). Every change goes through a
 * security-definer function that checks `exams.configure` again, validates,
 * and is audited by trigger. Publishing, putting a version into use and
 * changing a track's status are separate calls: nothing activates itself.
 */

type RpcError = { code?: string; message: string };

/** Refusals the database functions raise on purpose; their text is written for staff. */
const OWN_REFUSALS = [
  "Only a draft can be edited; create a new version",
  "Only a draft can be published",
  "Only a published configuration can be put into use",
  "This configuration is in use; put another version into use first",
  "Put a published configuration into use before opening this track",
  "The configuration in use needs a syllabus version confirmed by a person",
] as const;

function mapError(fn: string, error: RpcError): Result<never> {
  switch (error.code) {
    case "42501": {
      const own = OWN_REFUSALS.find((m) => error.message === m);
      return err("forbidden", own ?? "You do not have access to this.");
    }
    case "22023":
      // Validation messages from private.exam_configuration_problems().
      return err("invalid_input", error.message);
    case "P0002":
      return err("not_found", "Not found. Reload the page and try again.");
    case "23505":
      return err("conflict", "This track already has a draft; edit or discard it first.");
    default:
      log("error", "exam_config.rpc_failed", { fn, code: error.code });
      return err("internal", "Could not save this change.");
  }
}

export async function getExamConfigurations(
  client: UserClient,
  track: string,
): Promise<Result<ExamConfigurations>> {
  const code = trackCodeSchema.safeParse(track);
  if (!code.success) return err("not_found", "Unknown track.");
  const staff = await requireStaff(client, "exams.read");
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_exam_configurations", { p_track: code.data });
  if (error) return mapError("admin_exam_configurations", error);
  const parsed = examConfigurationsSchema.safeParse(data);
  if (!parsed.success) {
    log("error", "exam_config.shape");
    return err("internal", "Could not load this data.");
  }
  return ok(parsed.data);
}

export async function createConfigurationDraft(
  client: UserClient,
  track: string,
  fromId: string | null,
): Promise<Result<string>> {
  const code = trackCodeSchema.safeParse(track);
  if (!code.success) return err("not_found", "Unknown track.");
  if (fromId !== null && !configIdSchema.safeParse(fromId).success) {
    return err("invalid_input", "Unknown configuration.");
  }
  const staff = await requireStaff(client, "exams.configure");
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("create_exam_configuration_draft", {
    p_track: code.data,
    ...(fromId ? { p_from: fromId } : {}),
  });
  if (error) return mapError("create_exam_configuration_draft", error);
  return ok(data);
}

export async function saveConfigurationDraft(
  client: UserClient,
  id: string,
  raw: unknown,
): Promise<Result<null>> {
  if (!configIdSchema.safeParse(id).success) return err("invalid_input", "Unknown configuration.");
  const parsed = draftInputSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the values.");
  }
  const staff = await requireStaff(client, "exams.configure");
  if (!staff.ok) return staff;
  const v = parsed.data;
  const answerRules: Record<string, number> = {};
  if (v.numericDecimalPlaces !== undefined)
    answerRules.numeric_decimal_places = v.numericDecimalPlaces;
  if (v.integerMin !== undefined) answerRules.integer_min = v.integerMin;
  if (v.integerMax !== undefined) answerRules.integer_max = v.integerMax;
  const { error } = await client.rpc("update_exam_configuration_draft", {
    p_id: id,
    p_class_levels: v.classLevels,
    p_question_formats: v.questionFormats,
    p_syllabus_version: v.syllabusVersion,
    p_marking_scheme_codes: v.markingSchemes,
    p_answer_rules: answerRules,
    p_notes: v.notes,
  });
  if (error) return mapError("update_exam_configuration_draft", error);
  return ok(null);
}

type IdAction =
  | "discard_exam_configuration_draft"
  | "publish_exam_configuration"
  | "adopt_exam_configuration"
  | "retire_exam_configuration";

async function idAction(client: UserClient, fn: IdAction, id: string): Promise<Result<null>> {
  if (!configIdSchema.safeParse(id).success) return err("invalid_input", "Unknown configuration.");
  const staff = await requireStaff(client, "exams.configure");
  if (!staff.ok) return staff;
  const { error } = await client.rpc(fn, { p_id: id });
  if (error) return mapError(fn, error);
  return ok(null);
}

export const discardConfigurationDraft = (client: UserClient, id: string) =>
  idAction(client, "discard_exam_configuration_draft", id);
/** Freezes a draft. Does not put it into use or change the track's status. */
export const publishConfiguration = (client: UserClient, id: string) =>
  idAction(client, "publish_exam_configuration", id);
/** Puts a published version into use. Does not change the track's status. */
export const adoptConfiguration = (client: UserClient, id: string) =>
  idAction(client, "adopt_exam_configuration", id);
export const retireConfiguration = (client: UserClient, id: string) =>
  idAction(client, "retire_exam_configuration", id);

export async function setTrackStatus(
  client: UserClient,
  track: string,
  raw: { status: string; reason: string },
): Promise<Result<null>> {
  const code = trackCodeSchema.safeParse(track);
  if (!code.success) return err("not_found", "Unknown track.");
  const parsed = statusChangeSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the values.");
  }
  const staff = await requireStaff(client, "exams.configure");
  if (!staff.ok) return staff;
  const { error } = await client.rpc("set_exam_track_status", {
    p_track: code.data,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  });
  if (error) return mapError("set_exam_track_status", error);
  return ok(null);
}
