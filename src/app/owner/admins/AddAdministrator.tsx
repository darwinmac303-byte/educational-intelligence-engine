"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { findAccountAction, grantRoleAction, type FindState } from "../actions";
import { ActionForm } from "../ActionForm";

/**
 * Give an existing account a staff role. Registration is closed, so the
 * account must already exist (created by the provisioning script); the
 * lookup is by exact e-mail only.
 */
export function AddAdministrator({
  roles,
}: {
  roles: readonly { value: string; label: string; scope: string }[];
}) {
  const [state, find, pending] = useActionState<FindState, FormData>(findAccountAction, {});
  const account = state.account;
  const held = new Set(account?.roles.map((r) => r.role) ?? []);
  const isOwner = held.has("super_admin");
  const available = roles.filter((r) => !held.has(r.value as never));

  return (
    <div className="flex flex-col gap-4">
      <form action={find} aria-label="Find an account" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="find-email" className="text-sm font-medium">
            Account e-mail (exact)
          </label>
          <input
            id="find-email"
            name="email"
            type="email"
            required
            maxLength={320}
            autoComplete="off"
            className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm"
          />
        </div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Looking up…" : "Find account"}
        </Button>
      </form>
      {state.message ? <Notice tone={state.tone ?? "error"}>{state.message}</Notice> : null}

      {account ? (
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted p-4">
          <p className="text-sm">
            <span className="font-semibold text-ink">{account.display_name ?? account.email}</span>{" "}
            <span className="text-ink-muted">
              {account.email} · {account.is_synthetic ? "synthetic" : "real"} account
              {account.roles.length
                ? ` · already holds ${account.roles.map((r) => r.role).join(", ")}`
                : ""}
            </span>
          </p>
          {isOwner ? (
            <p className="text-sm text-ink-muted">
              This is an Owner account; owners are managed outside the app.
            </p>
          ) : account.account_status === "suspended" ? (
            <p className="text-sm text-ink-muted">
              This account is suspended and cannot be given a staff role.
            </p>
          ) : available.length === 0 ? (
            <p className="text-sm text-ink-muted">This account already holds every staff role.</p>
          ) : (
            <ActionForm action={grantRoleAction} label="Grant a staff role" submit="Grant role">
              <input type="hidden" name="userId" value={account.id} />
              <div className="flex flex-col gap-1">
                <label htmlFor="grant-role" className="text-sm font-medium">
                  Staff role
                </label>
                <select
                  id="grant-role"
                  name="role"
                  required
                  className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm"
                >
                  {available.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label} — {r.scope}
                    </option>
                  ))}
                </select>
              </div>
            </ActionForm>
          )}
        </div>
      ) : null}
    </div>
  );
}
