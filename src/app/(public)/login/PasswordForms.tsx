"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { passwordSignInAction, type FormState } from "./actions";

const initial: FormState = {};

export function PasswordForms({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(passwordSignInAction, initial);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-semibold">Sign in with email</h2>
      <form action={formAction} className="flex flex-col gap-3" aria-label="Sign in with email">
        <input type="hidden" name="next" value={next} />
        {state.message ? <Notice tone={state.tone ?? "error"}>{state.message}</Notice> : null}
        <Field
          label="Email"
          name="email"
          id="signin-email"
          type="email"
          autoComplete="email"
          required
          error={state.fields?.email}
        />
        <Field
          label="Password"
          name="password"
          id="signin-password"
          type="password"
          autoComplete="current-password"
          minLength={8}
          required
          error={state.fields?.password}
        />
        <Button type="submit" disabled={pending}>
          Sign in
        </Button>
      </form>
    </div>
  );
}
