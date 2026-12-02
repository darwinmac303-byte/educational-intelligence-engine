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
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Sign in to EIE</h1>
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
