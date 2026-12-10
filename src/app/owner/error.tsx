"use client";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/** Unexpected failure inside a console page. No error details are shown. */
export default function OwnerError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl py-10">
      <EmptyState
        icon="alert"
        title="This page could not be loaded"
        action={
          <Button variant="secondary" onClick={reset}>
            Try again
          </Button>
        }
      >
        Nothing was changed. If it keeps happening, check that the database is running.
      </EmptyState>
    </div>
  );
}
