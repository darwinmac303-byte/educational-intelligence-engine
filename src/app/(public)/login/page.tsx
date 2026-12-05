import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { googleSignInAction } from "./actions";
import { PasswordForms } from "./PasswordForms";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  google: "Google sign-in is not available right now. Try email instead.",
  link: "That sign-in link has expired or was already used. Please sign in again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  const error = params.error ? ERRORS[params.error] : undefined;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to EIE</h1>
        <p className="text-sm text-ink-muted">
          Registration is closed. This development build uses synthetic accounts only.
        </p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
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
