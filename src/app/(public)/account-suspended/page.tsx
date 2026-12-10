import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Account suspended", robots: { index: false } };

/**
 * Where a signed-in student lands when staff have suspended the account.
 * The sign-in itself is also refused (the auth user is banned) and every
 * session was ended when the suspension was made.
 */
export default function AccountSuspendedPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">This account is suspended</h1>
      <p className="text-sm text-ink-muted">
        You cannot use EIE with this account at the moment. If you think this is a mistake, contact
        the EIE team.
      </p>
      <form action="/auth/signout" method="post">
        <Button type="submit" variant="secondary">
          Sign out
        </Button>
      </form>
    </div>
  );
}
