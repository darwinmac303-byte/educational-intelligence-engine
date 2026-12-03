"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { passwordSignInAction, signUpAction, type FormState } from "./actions";

const initial: FormState = {};

function PasswordForm({ mode, next }: { mode: "sign-in" | "sign-up"; next: string }) {
  const [state, formAction, pending] = useActionState(
    mode === "sign-in" ? passwordSignInAction : signUpAction,
    initial,
  );
  const prefix = mode === "sign-in" ? "signin" : "signup";
  return (
    <form
      action={formAction}
      className="flex flex-col gap-3"
      aria-label={mode === "sign-in" ? "Sign in with email" : "Create an account with email"}
    >
      <input type="hidden" name="next" value={next} />
      {state.message ? <Notice tone={state.tone ?? "error"}>{state.message}</Notice> : null}
      <Field
        label="Email"
        name="email"
        id={`${prefix}-email`}
        type="email"
        autoComplete="email"
        required
        error={state.fields?.email}
      />
      <Field
        label="Password"
        name="password"
        id={`${prefix}-password`}
        type="password"
        autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
        minLength={8}
        required
        error={state.fields?.password}
      />
      <Button type="submit" disabled={pending}>
        {mode === "sign-in" ? "Sign in" : "Create account"}
      </Button>
    </form>
  );
}

export function PasswordForms({ next }: { next: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div>
        <h2 className="mb-2 font-semibold">Sign in with email</h2>
        <PasswordForm mode="sign-in" next={next} />
      </div>
      <div>
        <h2 className="mb-2 font-semibold">New here?</h2>
        <PasswordForm mode="sign-up" next={next} />
      </div>
    </div>
  );
}
