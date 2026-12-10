import "server-only";
import { postSignInPath } from "@/lib/auth/role-home";
import { err, ok, type Result } from "@/lib/result";
import { getSessionUser, type SessionUser } from "@/server/auth";
import type { UserClient } from "@/server/supabase/types";
import { can, getMyAccess, getMyAccountStatus, type Access } from "./access-service";
import type { Permission } from "./permissions";

export type StaffContext = { readonly user: SessionUser; readonly access: Access };

/**
 * The check every admin page and admin service runs first (ADR-034): a
 * verified session, an active account, then the named permission.
 * `unauthenticated` when signed out, `forbidden` otherwise. Layouts do not re-run on client
 * navigation, so pages must call this themselves.
 */
export async function requireStaff(
  client: UserClient,
  permission: Permission,
): Promise<Result<StaffContext>> {
  const user = await getSessionUser(client);
  if (!user.ok) return user;
  const [access, status] = await Promise.all([getMyAccess(client), getMyAccountStatus(client)]);
  if (!access.ok) return access;
  if (!status.ok) return status;
  if (
    status.value !== "active" ||
    !can(access.value, "admin.access") ||
    !can(access.value, permission)
  ) {
    return err("forbidden", "You do not have access to this.");
  }
  return ok({ user: user.value, access: access.value });
}

/**
 * Where to send the caller after sign-in, from their database-held access
 * (staff → /owner, students → the student app). See postSignInPath().
 */
export async function postSignInDestination(
  client: UserClient,
  next: string | null | undefined,
): Promise<string> {
  const access = await getMyAccess(client);
  return postSignInPath(next, access.ok && can(access.value, "admin.access"));
}

export type ConsoleAccess =
  | { readonly kind: "allowed"; readonly staff: StaffContext }
  | { readonly kind: "signed_out" }
  /** Not active staff: the console must not reveal itself (404). */
  | { readonly kind: "not_staff" }
  /** Active staff without this permission: an explicit permission-denied state (403). */
  | { readonly kind: "denied"; readonly staff: StaffContext };

/** requireStaff(), split into the cases the owner console renders differently. */
export async function checkConsoleAccess(
  client: UserClient,
  permission: Permission,
): Promise<ConsoleAccess> {
  const staff = await requireStaff(client, "admin.access");
  if (!staff.ok) {
    return staff.error.code === "unauthenticated" ? { kind: "signed_out" } : { kind: "not_staff" };
  }
  return can(staff.value.access, permission)
    ? { kind: "allowed", staff: staff.value }
    : { kind: "denied", staff: staff.value };
}
