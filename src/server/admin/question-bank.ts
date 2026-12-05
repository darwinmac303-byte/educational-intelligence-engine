import "server-only";
import { z } from "zod";
import { err, ok, type Result } from "@/lib/result";
import { can, requireStaff, type Access } from "@/server/authz";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

/**
 * Read-only question bank for staff (PF-5, first slice). Both calls are
 * security-definer functions that check the caller is content staff again.
 * Review decisions come back without reviewer ids (names stay off screen). A question shown here is
 * not evidence that it is educationally correct: its workflow state and
 * verification say what has been checked.
 */

export const WORKFLOW_STATES = [
  "draft",
  "submitted",
  "validating",
  "validation_failed",
  "in_review",
  "changes_requested",
  "reviewed",
  "approved",
  "published",
  "reopened",
  "retired",
  "rejected",
] as const;
export const CONTENT_ORIGINS = [
  "official_exam",
  "licensed",
  "owner_authored",
  "ai_generated",
  "synthetic_fixture",
] as const;

/**
 * Content staff only (reviewers and content admins), mirroring
 * private.is_content_staff(): they can already read every question, key and
 * review under RLS. Contributors (questions.edit alone) are not included.
 */
export function canSeeQuestions(access: Access): boolean {
  return can(access, "questions.review") || can(access, "questions.publish");
}

export const questionFiltersSchema = z.strictObject({
  state: z.enum(WORKFLOW_STATES).optional(),
  origin: z.enum(CONTENT_ORIGINS).optional(),
  track: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{1,31}$/)
    .optional(),
  search: z.string().trim().max(100, "Search for at most 100 characters.").optional(),
  before: z.string().datetime({ offset: true }).optional(),
  beforeId: z.string().uuid().optional(),
});
export type QuestionFilters = z.infer<typeof questionFiltersSchema>;

const questionRowSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: z.string(),
  origin: z.enum(CONTENT_ORIGINS),
  workflow_state: z.enum(WORKFLOW_STATES),
  rights_status: z.string(),
  version: z.number().int(),
  created_at: z.string(),
  stem_preview: z.string(),
  tracks: z.array(z.string()),
  verification: z.string().nullable(),
  independent_approvals: z.number().int(),
});
export type QuestionRow = z.infer<typeof questionRowSchema>;

const questionDetailSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: z.string(),
  stem: z.string(),
  origin: z.enum(CONTENT_ORIGINS),
  official_exam_ref: z.unknown().nullable(),
  has_generation_record: z.boolean(),
  rights_status: z.string(),
  workflow_state: z.enum(WORKFLOW_STATES),
  version: z.number().int(),
  content_hash: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  created_by_me: z.boolean().nullable(),
  source: z.object({ code: z.string(), title: z.string(), tier: z.string() }).nullable(),
  options: z.array(z.object({ label: z.string(), body: z.string() })),
  answer: z
    .object({
      key: z.record(z.string(), z.unknown()),
      verification: z.string(),
      verification_detail: z.string().nullable(),
    })
    .nullable(),
  explanations: z.array(
    z.object({
      body: z.string(),
      method_label: z.string().nullable(),
      workflow_state: z.string(),
      has_reference_solution: z.boolean(),
    }),
  ),
  tracks: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      difficulty: z.number().int(),
      difficulty_source: z.string(),
    }),
  ),
  topics: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      chapter: z.string(),
      subject: z.string(),
      is_primary: z.boolean(),
      classified_by: z.string(),
    }),
  ),
  independent_approvals: z.number().int(),
  reviews: z.array(
    z.object({
      decision: z.string(),
      notes: z.string().nullable(),
      created_at: z.string(),
      by_me: z.boolean().nullable(),
      by_author: z.boolean(),
    }),
  ),
});
export type QuestionDetail = z.infer<typeof questionDetailSchema>;

async function requireQuestionStaff(client: UserClient): Promise<Result<true>> {
  const staff = await requireStaff(client, "admin.access");
  if (!staff.ok) return staff;
  return canSeeQuestions(staff.value.access)
    ? ok(true)
    : err("forbidden", "You do not have access to this.");
}

function mapError(fn: string, error: { code?: string; message: string }): Result<never> {
  switch (error.code) {
    case "42501":
      return err("forbidden", "You do not have access to this.");
    case "22023":
      return err("invalid_input", error.message);
    case "P0002":
      return err("not_found", "Unknown question.");
    default:
      log("error", "question_bank.rpc_failed", { fn, code: error.code });
      return err("internal", "Could not load the question bank.");
  }
}

export const QUESTION_PAGE_SIZE = 50;

export async function listQuestions(
  client: UserClient,
  raw: unknown,
): Promise<Result<QuestionRow[]>> {
  const parsed = questionFiltersSchema.safeParse(raw);
  if (!parsed.success)
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the filters.");
  const staff = await requireQuestionStaff(client);
  if (!staff.ok) return staff;
  const f = parsed.data;
  const { data, error } = await client.rpc("admin_questions", {
    ...(f.state ? { p_state: f.state } : {}),
    ...(f.origin ? { p_origin: f.origin } : {}),
    ...(f.track ? { p_track: f.track } : {}),
    ...(f.search ? { p_search: f.search } : {}),
    p_limit: QUESTION_PAGE_SIZE,
    ...(f.before ? { p_before: f.before } : {}),
    ...(f.beforeId ? { p_before_id: f.beforeId } : {}),
  });
  if (error) return mapError("admin_questions", error);
  const rows = questionRowSchema.array().safeParse(data);
  if (!rows.success) {
    log("error", "question_bank.shape", { fn: "admin_questions" });
    return err("internal", "Could not load the question bank.");
  }
  return ok(rows.data);
}

export async function getQuestion(client: UserClient, id: string): Promise<Result<QuestionDetail>> {
  if (!z.string().uuid().safeParse(id).success) return err("not_found", "Unknown question.");
  const staff = await requireQuestionStaff(client);
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_question", { p_question: id });
  if (error) return mapError("admin_question", error);
  const parsed = questionDetailSchema.safeParse(data);
  if (!parsed.success) {
    log("error", "question_bank.shape", { fn: "admin_question" });
    return err("internal", "Could not load this question.");
  }
  return ok(parsed.data);
}
