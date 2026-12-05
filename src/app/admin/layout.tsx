import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { getOwnProfile, getSessionUser } from "@/server/auth";
import { can, getMyAccess } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";
import { adminNavFor } from "./admin-nav";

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
 * Admin guard, first of three checks (ADR-034): signed-out visitors go to
 * sign-in; signed-in users without admin.access get a 404, so the control
 * centre does not reveal itself. Every admin service call and the database
 * check the specific permission again.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/admin");
  const access = await getMyAccess(client);
  if (!access.ok || !can(access.value, "admin.access")) notFound();

  const profile = await getOwnProfile(client, user.value.id);
  const staffRoles = access.value.roles.filter((r) => r !== "student");
  return (
    <AppShell
      surface="admin"
      homeHref="/admin"
      groups={adminNavFor(access.value.permissions)}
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
