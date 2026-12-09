import type { ReactNode } from "react";
import { StudentShell } from "@/components/student/StudentShell";
import { loadStudentSession, readTheme } from "@/server/student/context";
import { switchContextAction } from "./shell-actions";

/**
 * Student app shell. Each page still checks the session itself and
 * redirects to sign-in with its own `next` (a layout cannot see the path);
 * RLS limits every read to the student's own rows. The session is loaded
 * once per request and shared with the page (React cache).
 */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const [session, theme] = await Promise.all([loadStudentSession(), readTheme()]);
  return (
    <StudentShell
      name={session?.profile?.displayName ?? null}
      contexts={session?.contexts ?? []}
      isStaff={session?.isStaff ?? false}
      theme={theme}
      switchAction={switchContextAction}
    >
      {children}
    </StudentShell>
  );
}
