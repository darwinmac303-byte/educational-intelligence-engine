"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { setPrimaryEnrollment } from "@/server/auth";
import { requireStudent, THEME_COOKIE, THEMES } from "@/server/student/context";

/** Makes another enrolment the current study context, then returns to the same page. */
export async function switchContextAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/dashboard");
  const returnTo = safeRedirectPath(formData.get("returnTo")?.toString());
  const result = await setPrimaryEnrollment(
    session.client,
    formData.get("enrollmentId")?.toString(),
  );
  revalidatePath("/", "layout");
  // A context-specific URL (/learn/<context>/…) would show the old context: go to its root.
  const target = /^\/(learn|progress)\//.test(returnTo) ? `/${returnTo.split("/")[1]}` : returnTo;
  redirect(result.ok ? target : "/settings/exams?error=switch");
}

/** Stores the appearance choice on this device (a cookie; no account data). */
export async function setThemeAction(formData: FormData): Promise<void> {
  await requireStudent("/settings/appearance");
  const value = formData.get("theme")?.toString() ?? "";
  if ((THEMES as readonly string[]).includes(value)) {
    (await cookies()).set(THEME_COOKIE, value, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  revalidatePath("/", "layout");
  redirect("/settings/appearance?saved=1");
}
