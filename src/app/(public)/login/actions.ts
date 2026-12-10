"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { signInWithPassword, startGoogleSignIn } from "@/server/auth";
import { postSignInDestination } from "@/server/authz";
import { originFromHeaders } from "@/server/request-origin";
import { createUserClient } from "@/server/supabase/server";

export type FormState = {
  readonly message?: string;
  readonly tone?: "error" | "info";
  readonly fields?: Readonly<Record<string, string>>;
};

export async function googleSignInAction(formData: FormData): Promise<void> {
  const next = safeRedirectPath(formData.get("next")?.toString());
  const client = await createUserClient();
  const result = await startGoogleSignIn(client, originFromHeaders(await headers()), next);
  if (!result.ok) redirect(`/login?error=google&next=${encodeURIComponent(next)}`);
  redirect(result.value);
}

export async function passwordSignInAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const client = await createUserClient();
  const result = await signInWithPassword(client, {
    email: formData.get("email")?.toString() ?? "",
    password: formData.get("password")?.toString() ?? "",
  });
  if (!result.ok) {
    return { tone: "error", message: result.error.message, fields: result.error.fields };
  }
  // The destination depends on the role the database holds for this account
  // (staff → /owner, students → the student app), never on the form.
  redirect(await postSignInDestination(client, formData.get("next")?.toString()));
}

// There is no sign-up action: public registration is closed (owner decision,
// 2026-12-05). Synthetic accounts are created with the service role.
