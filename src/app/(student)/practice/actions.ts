"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { startAttempt } from "@/server/exams";
import { requireStudent, START_ERROR_COOKIE } from "@/server/student/context";

function opt(v: FormDataEntryValue | null): string | undefined {
  const s = v?.toString().trim() ?? "";
  return s === "" ? undefined : s;
}

/** Only these pages start attempts, so only they can be returned to with an error. */
function safeReturn(v: FormDataEntryValue | null): string {
  const s = v?.toString() ?? "";
  return /^\/(practice|revise|tests\/[a-z-]{1,20})$/.test(s) ? s : "/practice";
}

/**
 * Starts a practice set or a timed test (EIE practice format) in the given
 * track, optionally narrowed to a subject or one chapter. The database
 * checks the track is open to the student and picks the questions.
 */
export async function startAttemptAction(formData: FormData): Promise<void> {
  const returnTo = safeReturn(formData.get("returnTo"));
  const session = await requireStudent(returnTo);
  const mode = formData.get("mode") === "exam" ? "exam" : "practice";
  const chapter = opt(formData.get("chapter"));
  const result = await startAttempt(session.client, {
    track: opt(formData.get("track")),
    mode,
    // A chapter already fixes the subject.
    subject: chapter ? undefined : opt(formData.get("subject")),
    chapter,
    count: opt(formData.get("count")) ?? 10,
    ...(mode === "exam" ? { durationMinutes: opt(formData.get("durationMinutes")) } : {}),
  });
  if (!result.ok) {
    // The message travels in a short-lived cookie, not the URL, so a crafted
    // link cannot put arbitrary text on the page.
    (await cookies()).set(START_ERROR_COOKIE, result.error.message.slice(0, 200), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30,
    });
    redirect(`${returnTo}?failed=1`);
  }
  redirect(`/attempts/${result.value.id}`);
}
