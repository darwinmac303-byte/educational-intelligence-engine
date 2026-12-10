import "server-only";
import { forbidden, notFound, redirect } from "next/navigation";
import type { Permission, StaffContext } from "@/server/authz";
import { checkConsoleAccess } from "@/server/authz";
import type { UserClient } from "@/server/supabase/types";

/**
 * Page-level owner-console guard. Call at the top of every /owner page,
 * before any data is read (layouts do not re-run on client navigation).
 *
 *   signed out                 → sign in, then back here
 *   not active staff (students) → 404, so the console never reveals itself
 *   staff without permission   → 403 permission-denied page (forbidden.tsx)
 *
 * This is a convenience and UX layer: every database function checks the
 * permission again and refuses with 42501.
 */
export async function guardAdminPage(
  client: UserClient,
  permission: Permission,
  path: string,
): Promise<StaffContext> {
  const result = await checkConsoleAccess(client, permission);
  switch (result.kind) {
    case "allowed":
      return result.staff;
    case "signed_out":
      redirect(`/login?next=${encodeURIComponent(path)}`);
    case "not_staff":
      notFound();
    case "denied":
      forbidden();
  }
}
