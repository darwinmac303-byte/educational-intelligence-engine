import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getSessionUser } from "@/server/auth";
import { getMyAccountStatus, postSignInDestination } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";
import { googleSignInAction } from "./actions";
import { PasswordForms } from "./PasswordForms";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  google: "Google sign-in is not available right now. Try email instead.",
  link: "That sign-in link has expired or was already used. Please sign in again.",
};

const REASONS: Record<string, string> = {
  expired: "Your session has ended. Sign in again to continue.",
  signed_out: "You have signed out.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  const error = params.error ? ERRORS[params.error] : undefined;
  const reason = params.reason ? REASONS[params.reason] : undefined;

  // Already signed in: go to the right place for this account's role. A
  // suspended account stays here (its pages would refuse it) and can sign out.
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (user.ok) {
    const status = await getMyAccountStatus(client);
    if (status.ok && status.value === "active") {
      redirect(await postSignInDestination(client, params.next));
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to EIE</h1>
        <p className="text-sm text-ink-muted">
          Registration is closed. This development build uses synthetic accounts only.
        </p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {reason && !error ? <Notice tone="info">{reason}</Notice> : null}
      <form action={googleSignInAction}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" variant="secondary" className="w-full sm:w-auto">
          Continue with Google
        </Button>
      </form>
      <PasswordForms next={next} />
    </div>
  );
}
