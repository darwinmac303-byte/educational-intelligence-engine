"use client";

import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";

/**
 * A page in the student app failed to render. No error details reach the
 * student (the server logs them); answers already saved are safe.
 */
export default function StudentError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center"
    >
      <h1 className="font-serif text-2xl font-semibold text-ink">This page could not load</h1>
      <p className="text-sm text-ink-muted">
        Something went wrong on our side. Answers you already saved are kept. Try again, or go back
        to Home.
      </p>
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <LinkButton href="/dashboard" variant="secondary">
          Home
        </LinkButton>
      </div>
    </div>
  );
}
