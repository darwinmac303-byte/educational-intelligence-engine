import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import type { NavGroup } from "@/components/shell/nav";
import { getOwnProfile, getSessionUser } from "@/server/auth";
import { can, getMyAccess } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";
import { STUDENT_NAV } from "../student-nav";

/**
 * Student app shell. Each page still checks the session itself and
 * redirects to sign-in with its own `next` (a layout cannot see the path);
 * RLS limits every read to the student's own rows.
 */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  let shellUser: { name: string; detail?: string } | null = null;
  let groups: readonly NavGroup[] = STUDENT_NAV;
  if (user.ok) {
    const [profile, access] = await Promise.all([
      getOwnProfile(client, user.value.id),
      getMyAccess(client),
    ]);
    shellUser = {
      name: (profile.ok ? profile.value.displayName : null) ?? "Your account",
      detail: "Student",
    };
    if (access.ok && can(access.value, "admin.access")) {
      groups = [
        ...STUDENT_NAV,
        { label: "Staff", items: [{ href: "/admin", label: "Control centre", icon: "shield" }] },
      ];
    }
  }
  return (
    <AppShell
      surface="student"
      homeHref="/dashboard"
      groups={groups}
      navLabel="Student"
      user={shellUser}
    >
      {children}
    </AppShell>
  );
}
