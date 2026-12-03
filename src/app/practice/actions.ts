"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { startAttempt } from "@/server/exams";
import { createUserClient } from "@/server/supabase/server";

const PRACTICE_ERROR_COOKIE = "eie_practice_error";

function opt(v: FormDataEntryValue | null): string | undefined {
  const s = v?.toString().trim() ?? "";
  return s === "" ? undefined : s;
}

export async function startAttemptAction(formData: FormData): Promise<void> {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/practice");
  const mode = formData.get("mode") === "exam" ? "exam" : "practice";
  const result = await startAttempt(client, {
    track: opt(formData.get("track")),
    mode,
    subject: opt(formData.get("subject")),
    count: opt(formData.get("count")) ?? 10,
    ...(mode === "exam" ? { durationMinutes: opt(formData.get("durationMinutes")) } : {}),
  });
  if (!result.ok) {
    // The message travels in a short-lived cookie, not the URL, so a crafted
    // link cannot put arbitrary text on the page.
    (await cookies()).set(PRACTICE_ERROR_COOKIE, result.error.message.slice(0, 200), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/practice",
      maxAge: 30,
    });
    redirect("/practice?failed=1");
  }
  redirect(`/attempts/${result.value.id}`);
}
