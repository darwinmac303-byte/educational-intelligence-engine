"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import type { ActionState } from "./action-state";

/**
 * A small form for one configuration action. The server action does the
 * permission check and validation; this only shows its answer.
 */
export function ActionForm({
  action,
  label,
  submit,
  variant = "primary",
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  submit: string;
  variant?: "primary" | "secondary";
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      // Submitting through a transition keeps what was typed when the server
      // refuses a value (a plain form action resets the form afterwards).
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      aria-label={label}
      className="flex flex-col gap-3"
    >
      {children}
      {state.message ? <Notice tone={state.tone ?? "error"}>{state.message}</Notice> : null}
      <div>
        <Button type="submit" variant={variant} disabled={pending}>
          {submit}
        </Button>
      </div>
    </form>
  );
}
