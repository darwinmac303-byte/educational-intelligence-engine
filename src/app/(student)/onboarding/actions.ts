"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { enrollInTrack, setPrimaryEnrollment, updateOwnProfile } from "@/server/auth";
import { requireStudent } from "@/server/student/context";

function text(v: FormDataEntryValue | null): string | null {
  const s = v?.toString().trim() ?? "";
  return s === "" ? null : s;
}

/**
 * Finishes onboarding in one step: name and class on the profile, the
 * chosen exam as the current study context, and the completion time. An
 * exam the student already has becomes current instead of failing.
 */
export async function completeOnboardingAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/onboarding");
  const profile = await updateOwnProfile(session.client, session.userId, {
    displayName: text(formData.get("displayName")) ?? undefined,
    classLevel: text(formData.get("classLevel")),
  });
  if (!profile.ok) redirect(`/onboarding?error=${profile.error.code}`);

  const trackId = text(formData.get("trackId")) ?? "";
  const enrolled = await enrollInTrack(session.client, {
    trackId,
    targetYear: text(formData.get("targetYear")),
    isPrimary: true,
  });
  if (!enrolled.ok) {
    const existing = session.enrollments.find((e) => e.trackId === trackId);
    if (enrolled.error.code !== "conflict" || !existing)
      redirect(`/onboarding?error=${enrolled.error.code}`);
    const primary = await setPrimaryEnrollment(session.client, existing.id);
    if (!primary.ok) redirect(`/onboarding?error=${primary.error.code}`);
  }

  await updateOwnProfile(session.client, session.userId, { onboardingCompleted: true });
  revalidatePath("/", "layout");
  redirect("/dashboard?welcome=1");
}
