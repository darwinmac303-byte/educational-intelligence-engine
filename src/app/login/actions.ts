"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { signInWithPassword, signUpWithPassword, startGoogleSignIn } from "@/server/auth";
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
  redirect(safeRedirectPath(formData.get("next")?.toString()));
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const client = await createUserClient();
  const result = await signUpWithPassword(
    client,
    {
      email: formData.get("email")?.toString() ?? "",
      password: formData.get("password")?.toString() ?? "",
    },
    originFromHeaders(await headers()),
  );
  if (!result.ok) {
    return { tone: "error", message: result.error.message, fields: result.error.fields };
  }
  if (result.value.needsEmailConfirmation) {
    // Same wording whether or not the email already had an account.
    return {
      tone: "info",
      message: "Check your email for a confirmation link to finish signing up.",
    };
  }
  redirect("/dashboard");
}
