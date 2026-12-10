import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { buildContexts, currentContext, type StudyContext } from "@/lib/student/contexts";
import { getOwnProfile, getSessionUser, listOwnEnrollments, type Profile } from "@/server/auth";
import type { Enrollment } from "@/server/auth";
import { can, getMyAccess, getMyAccountStatus } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";
import type { UserClient } from "@/server/supabase/types";

export type StudentSession = {
  readonly client: UserClient;
  readonly userId: string;
  readonly email: string | null;
  readonly profile: Profile | null;
  readonly enrollments: readonly Enrollment[];
  readonly enrollmentsFailed: boolean;
  readonly contexts: readonly StudyContext[];
  readonly current: StudyContext | null;
  readonly isStaff: boolean;
  /** Suspended by staff (or the status could not be read): pages refuse to render. */
  readonly blocked: boolean;
};

/**
 * Everything the student shell and pages share, loaded once per request
 * (React cache): the session, profile, enrolments and study contexts. RLS
 * limits every read to the caller's own rows.
 */
export const loadStudentSession = cache(async (): Promise<StudentSession | null> => {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) return null;
  const [profile, enrollments, access, status] = await Promise.all([
    getOwnProfile(client, user.value.id),
    listOwnEnrollments(client),
    getMyAccess(client),
    getMyAccountStatus(client),
  ]);
  const list = enrollments.ok ? enrollments.value : [];
  const p = profile.ok ? profile.value : null;
  const contexts = buildContexts(list, p?.classLevel ?? null);
  return {
    client,
    userId: user.value.id,
    email: user.value.email,
    profile: p,
    enrollments: list,
    enrollmentsFailed: !enrollments.ok,
    contexts,
    current: currentContext(contexts),
    isStaff: access.ok && can(access.value, "admin.access"),
    blocked: !status.ok || status.value !== "active",
  };
});

/** The student session, or a redirect to sign-in that returns to `path`. */
export async function requireStudent(path: string): Promise<StudentSession> {
  const session = await loadStudentSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (session.blocked) redirect("/account-suspended");
  return session;
}

export const THEME_COOKIE = "eie_theme";
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

/** The student's appearance choice (a device cookie; light by default). */
export async function readTheme(): Promise<Theme> {
  const value = (await cookies()).get(THEME_COOKIE)?.value;
  return (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "light";
}

export const START_ERROR_COOKIE = "eie_start_error";

/** The message of a failed start, set by startAttemptAction (never read from the URL). */
export async function readStartError(failed: string | undefined): Promise<string | undefined> {
  return failed ? (await cookies()).get(START_ERROR_COOKIE)?.value : undefined;
}

/** One of the student's own contexts by URL slug, or null (never another student's or an unknown one). */
export function contextFromSlug(session: StudentSession, slug: string) {
  return session.contexts.find((c) => c.slug === slug) ?? null;
}
