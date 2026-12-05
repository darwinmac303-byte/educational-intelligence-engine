import "server-only";
import { notFound, redirect } from "next/navigation";
import type { Permission, StaffContext } from "@/server/authz";
import { requireStaff } from "@/server/authz";
import type { UserClient } from "@/server/supabase/types";

/**
 * Page-level admin guard: signed out → sign in; no permission → 404, so the
 * control centre never reveals itself. Call at the top of every admin page,
 * before any data is read.
 */
export async function guardAdminPage(
  client: UserClient,
  permission: Permission,
  path: string,
): Promise<StaffContext> {
  const staff = await requireStaff(client, permission);
  if (staff.ok) return staff.value;
  if (staff.error.code === "unauthenticated") redirect(`/login?next=${encodeURIComponent(path)}`);
  notFound();
}
