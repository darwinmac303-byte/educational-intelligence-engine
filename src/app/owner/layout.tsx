import type { Metadata } from "next";
import type { ReactNode } from "react";
import { OwnerShell } from "@/components/owner/OwnerShell";
import { getOwnProfile } from "@/server/auth";
import { createUserClient } from "@/server/supabase/server";
import { adminNavFor } from "./admin-nav";
import { guardAdminPage } from "./guard";
import { ROLE_LABELS } from "./roles";

export const metadata: Metadata = {
  title: { default: "Console", template: "%s · EIE Console" },
  robots: { index: false, follow: false },
};

/**
 * The separate owner/admin interface. The layout refuses to render for
 * anyone who is not active staff (404), but it is not the guard: layouts do
 * not re-run on client navigation, so every page calls guardAdminPage()
 * itself, and the database checks again in every admin function.
 */
export default async function OwnerLayout({ children }: { children: ReactNode }) {
  const client = await createUserClient();
  const { user, access } = await guardAdminPage(client, "admin.access", "/owner");
  const profile = await getOwnProfile(client, user.id);
  const staffRoles = access.roles.filter((r) => r !== "student");
  const isOwner = staffRoles.includes("super_admin");
  return (
    <OwnerShell
      groups={adminNavFor(access.permissions)}
      environment="Local development · synthetic accounts only · registration closed"
      user={{
        name: (profile.ok ? profile.value.displayName : null) ?? user.email ?? "Staff account",
        roleLabel: staffRoles.map((r) => ROLE_LABELS[r]).join(" · "),
        isOwner,
      }}
    >
      {children}
    </OwnerShell>
  );
}
