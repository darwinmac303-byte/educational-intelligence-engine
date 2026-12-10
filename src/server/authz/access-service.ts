import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { isPermission, isRole, type Permission, type Role } from "./permissions";

export type Access = {
  readonly roles: readonly Role[];
  readonly permissions: ReadonlySet<Permission>;
};

/**
 * The signed-in caller's roles and permissions, as the database computes
 * them (public.my_access). The database stays the authority: RLS and the
 * admin functions check the same permissions again on every read and write.
 */
export async function getMyAccess(client: UserClient): Promise<Result<Access>> {
  const { data, error } = await client.rpc("my_access");
  if (error) {
    log("error", "authz.my_access_failed", { code: error.code });
    return err("internal", "Could not check your access.");
  }
  const row = data?.[0];
  return ok({
    roles: (row?.roles ?? []).filter(isRole),
    permissions: new Set((row?.permissions ?? []).filter(isPermission)),
  });
}

export function can(access: Access, permission: Permission): boolean {
  return access.permissions.has(permission);
}

/** `forbidden` unless the caller holds the permission. */
export function requirePermission(access: Access, permission: Permission): Result<true> {
  return can(access, permission) ? ok(true) : err("forbidden", "You do not have access to this.");
}

export type AccountStatus = "active" | "suspended";

/**
 * The caller's own account status (profiles.account_status, set only by
 * staff with students.manage_access). Errors are returned, never read as
 * "active".
 */
export async function getMyAccountStatus(client: UserClient): Promise<Result<AccountStatus>> {
  const { data, error } = await client.rpc("my_account_status");
  // The database refuses every request from a suspended account with 42501
  // "account suspended" (private.reject_suspended_request, migration
  // 20261210110000), including this one.
  if (error?.code === "42501" && error.message === "account suspended") return ok("suspended");
  if (error) {
    log("error", "authz.account_status_failed", { code: error.code });
    return err("internal", "Could not check your account.");
  }
  return data === "suspended" || data === "active"
    ? ok(data)
    : err("internal", "Could not check your account.");
}
