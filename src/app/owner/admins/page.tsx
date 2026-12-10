import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES } from "@/server/authz/permissions";
import { GRANTABLE_ROLES, listStaff, type StaffAccount } from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import { grantRoleAction, revokeRoleAction } from "../actions";
import { ActionForm } from "../ActionForm";
import { formatDateTime } from "../format";
import { guardAdminPage } from "../guard";
import { ROLE_LABELS, ROLE_SCOPES } from "../roles";
import { AddAdministrator } from "./AddAdministrator";

export const metadata: Metadata = { title: "Administrators" };

const GRANTABLE = GRANTABLE_ROLES.map((r) => ({
  value: r,
  label: ROLE_LABELS[r],
  scope: ROLE_SCOPES[r],
}));

export default async function AdminsPage() {
  const client = await createUserClient();
  const { user } = await guardAdminPage(client, "roles.manage", "/owner/admins");
  const staff = await listStaff(client);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="People · Owner only"
        title="Administrators"
        description="Staff accounts and their roles. A role is a fixed set of permissions; the database enforces them on every request, so a change applies at once. Every grant and revocation is in the audit log."
      />

      <Panel title="Staff accounts">
        {!staff.ok ? (
          <Notice tone="error">{staff.error.message}</Notice>
        ) : staff.value.length === 0 ? (
          <EmptyState icon="shield" title="No staff accounts yet" />
        ) : (
          <ul className="divide-y divide-line">
            {staff.value.map((a) => (
              <StaffRow key={a.id} account={a} self={a.id === user.id} />
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Add an administrator"
        description="Find an existing account by its exact e-mail, then grant a staff role. The Owner role cannot be granted here."
      >
        <AddAdministrator roles={GRANTABLE} />
      </Panel>

      <Panel
        title="What each role can do"
        description="Read-only. The same table lives in the database (private.role_permissions) and a test keeps the two identical."
      >
        <Table
          caption="Permissions by role"
          captionHidden
          head={["Permission", ...ROLES.filter((r) => r !== "student").map((r) => ROLE_LABELS[r])]}
        >
          {PERMISSIONS.map((p) => (
            <tr key={p}>
              <Th>
                <code className="text-xs">{p}</code>
              </Th>
              {ROLES.filter((r) => r !== "student").map((r) => (
                <Td key={r}>
                  {ROLE_PERMISSIONS[r].includes(p) ? (
                    <span aria-label="Yes" className="text-success">
                      ●
                    </span>
                  ) : (
                    <span aria-label="No" className="text-line-strong">
                      ·
                    </span>
                  )}
                </Td>
              ))}
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}

function StaffRow({ account: a, self }: { account: StaffAccount; self: boolean }) {
  const isOwner = a.roles.some((r) => r.role === "super_admin");
  const held = new Set(a.roles.map((r) => r.role));
  const addable = GRANTABLE.filter((r) => !held.has(r.value));
  return (
    <li className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{a.display_name ?? a.email ?? "Unnamed"}</span>
          {self ? <Badge tone="brand">You</Badge> : null}
          <Badge tone={a.is_synthetic ? "neutral" : "accent"}>
            {a.is_synthetic ? "Synthetic" : "Real"}
          </Badge>
          {a.account_status === "suspended" ? <Badge tone="danger">Suspended</Badge> : null}
        </p>
        <p className="text-sm text-ink-muted">{a.email}</p>
        <p className="text-xs text-ink-muted">Last sign-in {formatDateTime(a.last_sign_in_at)}</p>
      </div>
      <div className="flex flex-col gap-2 lg:items-end">
        <ul className="flex flex-wrap gap-2" aria-label={`Roles of ${a.email ?? "this account"}`}>
          {a.roles.map((r) => (
            <li
              key={r.role}
              className="flex items-center gap-1.5 rounded-full border border-line bg-surface-muted py-1 pr-1 pl-3 text-xs font-semibold text-ink"
            >
              {ROLE_LABELS[r.role]}
              {r.role === "super_admin" || self ? null : (
                <ActionForm
                  action={revokeRoleAction}
                  label={`Revoke ${ROLE_LABELS[r.role]} from ${a.email ?? "this account"}`}
                  submit="Revoke"
                  inline
                >
                  <input type="hidden" name="userId" value={a.id} />
                  <input type="hidden" name="role" value={r.role} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
        {isOwner ? (
          <p className="text-xs text-ink-muted">
            Owner accounts are provisioned and removed outside the app.
          </p>
        ) : self ? (
          <p className="text-xs text-ink-muted">You cannot change your own roles.</p>
        ) : addable.length > 0 && a.account_status === "active" ? (
          <ActionForm
            action={grantRoleAction}
            label={`Add a role to ${a.email ?? "this account"}`}
            submit="Add role"
            inline
          >
            <input type="hidden" name="userId" value={a.id} />
            <label className="sr-only" htmlFor={`add-${a.id}`}>
              Role to add
            </label>
            <select
              id={`add-${a.id}`}
              name="role"
              className="min-h-10 rounded-md border border-line-strong bg-surface px-2 text-sm"
            >
              {addable.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </ActionForm>
        ) : null}
      </div>
    </li>
  );
}
