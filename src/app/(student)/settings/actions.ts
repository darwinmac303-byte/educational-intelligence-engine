"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  enrollInTrack,
  setPrimaryEnrollment,
  updateEnrollmentTargetYear,
  updateOwnProfile,
} from "@/server/auth";
import { requireStudent } from "@/server/student/context";

function text(v: FormDataEntryValue | null): string | null {
  const s = v?.toString().trim() ?? "";
  return s === "" ? null : s;
}

/** Name and class. Changing the class changes which CBSE chapters the CBSE context shows. */
export async function updateProfileAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/settings/profile");
  const result = await updateOwnProfile(session.client, session.userId, {
    displayName: text(formData.get("displayName")) ?? undefined,
    classLevel: text(formData.get("classLevel")),
  });
  revalidatePath("/", "layout");
  redirect(
    result.ok ? "/settings/profile?saved=1" : `/settings/profile?error=${result.error.code}`,
  );
}

export async function makeCurrentExamAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/settings/exams");
  const result = await setPrimaryEnrollment(
    session.client,
    formData.get("enrollmentId")?.toString(),
  );
  revalidatePath("/", "layout");
  redirect(result.ok ? "/settings/exams?saved=current" : "/settings/exams?error=switch");
}

export async function updateTargetYearAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/settings/exams");
  const result = await updateEnrollmentTargetYear(
    session.client,
    formData.get("enrollmentId")?.toString(),
    formData.get("targetYear")?.toString() ?? "",
  );
  revalidatePath("/", "layout");
  redirect(result.ok ? "/settings/exams?saved=year" : `/settings/exams?error=${result.error.code}`);
}

/** Adds an exam the account can open (the database refuses any other). It does not become current. */
export async function addExamAction(formData: FormData): Promise<void> {
  const session = await requireStudent("/settings/exams");
  const result = await enrollInTrack(session.client, {
    trackId: text(formData.get("trackId")) ?? "",
    targetYear: text(formData.get("targetYear")),
    isPrimary: session.enrollments.length === 0,
  });
  revalidatePath("/", "layout");
  redirect(
    result.ok ? "/settings/exams?saved=added" : `/settings/exams?error=${result.error.code}`,
  );
}
