import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { getOwnProfile } from "@/server/auth";
import { createUserClient } from "@/server/supabase/server";
import { adminNavFor } from "./admin-nav";
import { guardAdminPage } from "./guard";

export const metadata: Metadata = {
  title: { default: "Control centre", template: "%s · Control centre · EIE" },
  robots: { index: false, follow: false },
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Owner",
  content_admin: "Content admin",
  rights_manager: "Rights manager",
  senior_reviewer: "Senior reviewer",
  reviewer: "Reviewer",
  contributor: "Contributor",
  support: "Support",
  analyst: "Analyst",
};

/**
 * Control-centre shell. The layout checks admin.access to decide whether to
 * render the shell at all, but it is not the guard: layouts do not re-run on
 * client navigation, so every admin page calls guardAdminPage() itself, and
 * the database checks again in the admin functions (ADR-034).
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const client = await createUserClient();
  const { user, access } = await guardAdminPage(client, "admin.access", "/admin");
  const profile = await getOwnProfile(client, user.id);
  const staffRoles = access.roles.filter((r) => r !== "student");
  return (
    <AppShell
      surface="admin"
      homeHref="/admin"
      groups={adminNavFor(access.permissions)}
      navLabel="Control centre"
      user={{
        name: (profile.ok ? profile.value.displayName : null) ?? "Staff account",
        detail: staffRoles.map((r) => ROLE_LABELS[r] ?? r).join(" · "),
      }}
    >
      {children}
    </AppShell>
  );
}
