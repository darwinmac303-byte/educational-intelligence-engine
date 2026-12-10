import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { emailPasswordSchema, fieldErrors } from "./schemas";

/** Builds the absolute callback URL Supabase redirects back to after OAuth or email confirmation. */
export function callbackUrl(origin: string, next: string | null | undefined): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", safeRedirectPath(next));
  return url.toString();
}

/** Starts Google sign-in (PKCE). Returns the provider URL to redirect the browser to. */
export async function startGoogleSignIn(
  client: UserClient,
  origin: string,
  next: string | null | undefined,
): Promise<Result<string>> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(origin, next), skipBrowserRedirect: true },
  });
  if (error || !data.url) {
    log("warn", "auth.google_start_failed", { code: error?.code ?? "no_url" });
    return err("internal", "Google sign-in is not available right now. Try email instead.");
  }
  return ok(data.url);
}

export async function signInWithPassword(
  client: UserClient,
  raw: unknown,
): Promise<Result<{ userId: string }>> {
  const parsed = emailPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const { data, error } = await client.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "user_banned") {
      return err(
        "forbidden",
        "This account is suspended. Contact the EIE team if you think this is a mistake.",
      );
    }
    if (error?.code === "email_not_confirmed") {
      return err("forbidden", "Confirm your email address first. Check your inbox for the link.");
    }
    // Same message for unknown email and wrong password (no account enumeration).
    return err("unauthenticated", "Email or password is incorrect.");
  }
  return ok({ userId: data.user.id });
}

export type SignUpOutcome = { readonly needsEmailConfirmation: boolean };

/**
 * Public registration is closed (owner decision, 2026-12-05). Supabase Auth
 * refuses sign-ups too (`enable_signup: false`); this is the service-layer
 * check. Opening registration needs the owner's approval of the security
 * review and the real-user plan (docs/architecture/PLATFORM_ARCHITECTURE.md
 * §6.2), not a code change alone.
 */
export const REGISTRATION_OPEN = false;

export async function signUpWithPassword(
  client: UserClient,
  raw: unknown,
  origin: string,
): Promise<Result<SignUpOutcome>> {
  if (!REGISTRATION_OPEN) {
    return err("forbidden", "Registration is closed.");
  }
  const parsed = emailPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const { data, error } = await client.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: callbackUrl(origin, "/dashboard") },
  });
  if (error) {
    if (error.code === "signup_disabled") {
      return err("forbidden", "Registration is closed.");
    }
    if (error.code === "weak_password") {
      return err("invalid_input", "Choose a stronger password.", { password: error.message });
    }
    log("warn", "auth.sign_up_failed", { code: error.code ?? "unknown" });
    return err("internal", "Could not create the account. Try again in a moment.");
  }
  return ok({ needsEmailConfirmation: !data.session });
}

/** Exchanges the one-time code from the OAuth or email-confirmation redirect for a session. */
export async function completeSignIn(
  client: UserClient,
  code: string | null,
): Promise<Result<null>> {
  if (!code) return err("invalid_input", "The sign-in link is missing its code.");
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) {
    log("warn", "auth.code_exchange_failed", { code: error.code ?? "unknown" });
    return err("unauthenticated", "That sign-in link has expired or was already used.");
  }
  return ok(null);
}

/** Signs out this browser, or (`global`) every session of the account. */
export async function signOut(
  client: UserClient,
  scope: "local" | "global" = "local",
): Promise<Result<null>> {
  const { error } = await client.auth.signOut({ scope });
  if (error) {
    log("warn", "auth.sign_out_failed", { code: error.code ?? "unknown" });
    return err("internal", "Could not sign out. Try again.");
  }
  return ok(null);
}
