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
  inline = false,
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  submit: string;
  variant?: "primary" | "secondary" | "danger";
  /** Compact single-row form (a small button beside its fields), e.g. inside a role chip. */
  inline?: boolean;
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
      className={inline ? "flex flex-wrap items-center gap-2" : "flex flex-col gap-3"}
    >
      {children}
      {inline ? (
        <>
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className="min-h-8 rounded-full border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60"
          >
            {pending ? "…" : submit}
          </button>
          {state.message ? (
            <span
              role={state.tone === "info" ? "status" : "alert"}
              className={`text-xs ${state.tone === "info" ? "text-success" : "text-danger"}`}
            >
              {state.message}
            </span>
          ) : null}
        </>
      ) : (
        <>
          {state.message ? <Notice tone={state.tone ?? "error"}>{state.message}</Notice> : null}
          <div>
            <Button
              type="submit"
              variant={variant}
              disabled={pending}
              aria-busy={pending || undefined}
            >
              {pending ? "Working…" : submit}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
