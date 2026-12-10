import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import type { z } from "zod";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import {
  confirmVersionSchema,
  contentInventorySchema,
  curriculumSchema,
  findAccountSchema,
  flagChangeSchema,
  roleChangeSchema,
  setStudentStatusSchema,
  STUDENT_PAGE_SIZE,
  staffAccountSchema,
  studentDetailSchema,
  studentListSchema,
  studentQuerySchema,
  type AccountStatus,
  type ContentInventory,
  type Curriculum,
  type StaffAccount,
  type StudentDetail,
  type StudentList,
  type StudentQuery,
} from "./schemas";

/**
 * Owner-console services. Pages and actions call guardAdminPage() or
 * requireStaff() first; every database function checks the same permission
 * again (the security boundary) and audits privileged writes.
 *
 * Database messages raised with 22023 are written for people in the
 * migration and are passed through; any other error becomes a fixed message.
 */
function mapError(op: string, error: PostgrestError): Result<never> {
  if (error.code === "42501") return err("forbidden", "You do not have permission to do this.");
  if (error.code === "P0002") return err("not_found", "That record was not found.");
  if (error.code === "22023") {
    const msg = error.message.charAt(0).toUpperCase() + error.message.slice(1);
    return err("invalid_input", msg.endsWith(".") ? msg : `${msg}.`);
  }
  log("error", "owner.rpc_failed", { op, code: error.code });
  return err("internal", "Something went wrong. Try again.");
}

function parse<T>(op: string, schema: z.ZodType<T>, data: unknown): Result<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    log("error", "owner.rpc_shape", { op });
    return err("internal", "Could not load this data.");
  }
  return ok(parsed.data);
}

// --- Students -------------------------------------------------------------------

export function parseStudentQuery(raw: Record<string, unknown>): StudentQuery {
  const parsed = studentQuerySchema.safeParse(raw);
  return parsed.success ? parsed.data : { q: "", page: 1 };
}

export async function listStudents(
  client: UserClient,
  query: StudentQuery,
): Promise<Result<StudentList>> {
  const { data, error } = await client.rpc("admin_students", {
    ...(query.q ? { p_query: query.q } : {}),
    ...(query.status ? { p_status: query.status } : {}),
    ...(query.kind ? { p_synthetic: query.kind === "synthetic" } : {}),
    p_limit: STUDENT_PAGE_SIZE,
    p_offset: (query.page - 1) * STUDENT_PAGE_SIZE,
  });
  if (error) return mapError("admin_students", error);
  return parse("admin_students", studentListSchema, data);
}

/** One student. Each call is recorded in the audit log by the database. */
export async function getStudent(client: UserClient, id: string): Promise<Result<StudentDetail>> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return err("not_found", "That record was not found.");
  const { data, error } = await client.rpc("admin_student", { p_user: id });
  if (error) return mapError("admin_student", error);
  return parse("admin_student", studentDetailSchema, data);
}

export async function setStudentStatus(
  client: UserClient,
  raw: unknown,
): Promise<Result<AccountStatus>> {
  const input = setStudentStatusSchema.safeParse(raw);
  if (!input.success) {
    return err("invalid_input", input.error.issues[0]?.message ?? "Check the form.");
  }
  const { data, error } = await client.rpc("admin_set_student_status", {
    p_user: input.data.userId,
    p_status: input.data.status,
    ...(input.data.reason ? { p_reason: input.data.reason } : {}),
  });
  if (error) return mapError("admin_set_student_status", error);
  return ok(data);
}

// --- Staff ------------------------------------------------------------------------

export async function listStaff(client: UserClient): Promise<Result<StaffAccount[]>> {
  const { data, error } = await client.rpc("admin_staff");
  if (error) return mapError("admin_staff", error);
  return parse("admin_staff", staffAccountSchema.array(), data);
}

/** Exact e-mail lookup; `null` when no account has that address. */
export async function findAccount(
  client: UserClient,
  raw: unknown,
): Promise<Result<StaffAccount | null>> {
  const input = findAccountSchema.safeParse(raw);
  if (!input.success) {
    return err("invalid_input", input.error.issues[0]?.message ?? "Enter an e-mail address.");
  }
  const { data, error } = await client.rpc("admin_find_account", { p_email: input.data.email });
  if (error) return mapError("admin_find_account", error);
  if (data === null) return ok(null);
  return parse("admin_find_account", staffAccountSchema, data);
}

export async function changeStaffRole(
  client: UserClient,
  change: "grant" | "revoke",
  raw: unknown,
): Promise<Result<StaffAccount>> {
  const input = roleChangeSchema.safeParse(raw);
  if (!input.success) return err("invalid_input", "Choose a staff role.");
  const fn = change === "grant" ? "admin_grant_role" : "admin_revoke_role";
  const { data, error } = await client.rpc(fn, {
    p_user: input.data.userId,
    p_role: input.data.role,
  });
  if (error) return mapError(fn, error);
  return parse(fn, staffAccountSchema, data);
}

// --- Settings -----------------------------------------------------------------------

export async function setFeatureFlag(client: UserClient, raw: unknown): Promise<Result<boolean>> {
  const input = flagChangeSchema.safeParse(raw);
  if (!input.success) return err("invalid_input", "That setting is not valid.");
  const { data, error } = await client.rpc("admin_set_feature_flag", {
    p_key: input.data.key,
    p_enabled: input.data.enabled,
  });
  if (error) return mapError("admin_set_feature_flag", error);
  return ok(data);
}

// --- Curriculum ---------------------------------------------------------------------

export async function getCurriculum(
  client: UserClient,
  track: string,
  version?: string,
): Promise<Result<Curriculum>> {
  if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(track)) return err("not_found", "That track was not found.");
  const v = version && /^[0-9a-f-]{36}$/i.test(version) ? version : undefined;
  const { data, error } = await client.rpc("admin_curriculum", {
    p_track: track,
    ...(v ? { p_version: v } : {}),
  });
  if (error) return mapError("admin_curriculum", error);
  return parse("admin_curriculum", curriculumSchema, data);
}

export async function confirmSyllabusVersion(
  client: UserClient,
  raw: unknown,
): Promise<Result<null>> {
  const input = confirmVersionSchema.safeParse(raw);
  if (!input.success) {
    return err("invalid_input", input.error.issues[0]?.message ?? "Type the version code.");
  }
  const { error } = await client.rpc("admin_confirm_syllabus_version", {
    p_version: input.data.versionId,
    p_typed_code: input.data.typedCode,
  });
  if (error) return mapError("admin_confirm_syllabus_version", error);
  return ok(null);
}

// --- Content ----------------------------------------------------------------------------

export async function getContentInventory(client: UserClient): Promise<Result<ContentInventory>> {
  const { data, error } = await client.rpc("admin_content_inventory");
  if (error) return mapError("admin_content_inventory", error);
  return parse("admin_content_inventory", contentInventorySchema, data);
}
