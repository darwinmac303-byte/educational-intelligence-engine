import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Sign-in and security" };

export default async function SecuritySettings() {
  const session = await requireStudent("/settings/security");
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Sign-in and security
      </h1>
      <section
        aria-labelledby="signin"
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="signin" className="text-base font-semibold text-ink">
          How you sign in
        </h2>
        <p className="text-sm text-ink">{session.email ?? "This account has no email address."}</p>
        <p className="text-sm text-ink-muted">
          Changing your password or email is not available in this development build yet.
        </p>
      </section>
      <section
        aria-labelledby="signout"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="signout" className="text-base font-semibold text-ink">
          Sign out
        </h2>
        <p className="text-sm text-ink-muted">Signs you out of this browser.</p>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="secondary">
            Sign out
          </Button>
        </form>
      </section>
    </>
  );
}
