import "server-only";
import type { z } from "zod";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import {
  auditQuerySchema,
  examTracksSchema,
  knowledgeCoverageSchema,
  overviewSchema,
  type AdminExamTrack,
  type KnowledgeCoverage,
  type Overview,
} from "./schemas";

/**
 * Read-only control-centre data (PF-2). Pages call guardAdminPage() first;
 * the database functions check the same permission again and raise 42501
 * otherwise, which maps to `forbidden` here.
 */
async function callJson<T>(
  client: UserClient,
  fn: "admin_overview" | "admin_exam_tracks" | "admin_knowledge_coverage",
  schema: z.ZodType<T>,
): Promise<Result<T>> {
  const { data, error } = await client.rpc(fn);
  if (error) {
    if (error.code === "42501") return err("forbidden", "You do not have access to this.");
    log("error", "admin.rpc_failed", { fn, code: error.code });
    return err("internal", "Could not load this data.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    log("error", "admin.rpc_shape", { fn });
    return err("internal", "Could not load this data.");
  }
  return ok(parsed.data);
}

export const getOverview = (client: UserClient): Promise<Result<Overview>> =>
  callJson(client, "admin_overview", overviewSchema);

export const getAdminExamTracks = (client: UserClient): Promise<Result<AdminExamTrack[]>> =>
  callJson(client, "admin_exam_tracks", examTracksSchema);

export const getKnowledgeCoverage = (client: UserClient): Promise<Result<KnowledgeCoverage>> =>
  callJson(client, "admin_knowledge_coverage", knowledgeCoverageSchema);

export type AuditEntry = {
  readonly id: number;
  readonly at: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly entity: string;
  readonly entityId: string | null;
  readonly before: unknown;
  readonly after: unknown;
};

export const AUDIT_PAGE_SIZE = 50;

/** One page of the audit log, newest first (keyset pagination by id). */
export async function listAuditLog(
  client: UserClient,
  query: { before?: unknown; entity?: unknown },
): Promise<Result<{ entries: AuditEntry[]; nextBefore: number | null }>> {
  const q = auditQuerySchema.safeParse(query);
  if (!q.success) return err("invalid_input", "That filter is not valid.");
  const { data, error } = await client.rpc("admin_audit_log", {
    p_limit: AUDIT_PAGE_SIZE,
    ...(q.data.before ? { p_before_id: q.data.before } : {}),
    ...(q.data.entity ? { p_entity: q.data.entity } : {}),
  });
  if (error) {
    if (error.code === "42501") return err("forbidden", "You do not have access to this.");
    log("error", "admin.audit_failed", { code: error.code });
    return err("internal", "Could not load the audit log.");
  }
  const entries = (data ?? []).map((r) => ({
    id: r.id,
    at: r.at,
    actorId: r.actor_id,
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
    before: r.before,
    after: r.after,
  }));
  const last = entries.at(-1);
  return ok({ entries, nextBefore: entries.length === AUDIT_PAGE_SIZE && last ? last.id : null });
}
