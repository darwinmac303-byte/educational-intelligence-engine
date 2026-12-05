import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { getSessionUser, type SessionUser } from "@/server/auth";
import type { UserClient } from "@/server/supabase/types";
import { can, getMyAccess, type Access } from "./access-service";
import type { Permission } from "./permissions";

export type StaffContext = { readonly user: SessionUser; readonly access: Access };

/**
 * The check every admin page and admin service runs first (ADR-034): a
 * verified session, then the named permission. `unauthenticated` when signed
 * out, `forbidden` without the permission. Layouts do not re-run on client
 * navigation, so pages must call this themselves.
 */
export async function requireStaff(
  client: UserClient,
  permission: Permission,
): Promise<Result<StaffContext>> {
  const user = await getSessionUser(client);
  if (!user.ok) return user;
  const access = await getMyAccess(client);
  if (!access.ok) return access;
  if (!can(access.value, "admin.access") || !can(access.value, permission)) {
    return err("forbidden", "You do not have access to this.");
  }
  return ok({ user: user.value, access: access.value });
}
