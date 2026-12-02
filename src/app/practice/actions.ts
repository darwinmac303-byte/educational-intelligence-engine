"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { startAttempt } from "@/server/exams";
import { createUserClient } from "@/server/supabase/server";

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
  if (!result.ok) redirect(`/practice?error=${encodeURIComponent(result.error.message)}`);
  redirect(`/attempts/${result.value.id}`);
}
