"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { enrollInTrack, getSessionUser, updateOwnProfile } from "@/server/auth";
import { createUserClient } from "@/server/supabase/server";

function emptyToNull(value: FormDataEntryValue | null): string | null {
  const text = value?.toString().trim() ?? "";
  return text === "" ? null : text;
}

export async function enrollAction(formData: FormData): Promise<void> {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/dashboard");

  const result = await enrollInTrack(client, {
    trackId: formData.get("trackId")?.toString() ?? "",
    targetYear: emptyToNull(formData.get("targetYear")),
    isPrimary: formData.get("isPrimary") === "on",
  });
  revalidatePath("/dashboard");
  redirect(result.ok ? "/dashboard?notice=enrolled" : `/dashboard?error=${result.error.code}`);
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/dashboard");

  const result = await updateOwnProfile(client, user.value.id, {
    displayName: emptyToNull(formData.get("displayName")) ?? undefined,
    classLevel: emptyToNull(formData.get("classLevel")),
  });
  revalidatePath("/dashboard");
  redirect(result.ok ? "/dashboard?notice=profile" : `/dashboard?error=${result.error.code}`);
}
