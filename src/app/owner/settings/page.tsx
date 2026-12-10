import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { REGISTRATION_OPEN } from "@/server/auth/auth-service";
import { listFeatureFlags } from "@/server/platform";
import { createUserClient } from "@/server/supabase/server";
import { setFlagAction } from "../actions";
import { ActionForm } from "../ActionForm";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Settings" };

const FLAG_NOTES: Record<string, string> = {
  "ads.enabled":
    "Global ads kill switch. No ad placement is built yet; when one is, ads may appear only on the dashboard and curriculum browsing, never in lessons, practice, mocks or exams.",
  "content.fixtures_visible":
    "Shows synthetic fixture questions in non-production builds so the student app can be tested. Must be off in production.",
};

export default async function SettingsPage() {
  const client = await createUserClient();
  const { user } = await guardAdminPage(client, "settings.manage", "/owner/settings");
  const flags = await listFeatureFlags(client);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Platform · Owner only"
        title="Settings"
        description="Platform switches, access rules and account security. Every change here is recorded in the audit log."
      />

      <Panel
        title="Platform configuration"
        description="Feature flags, read and written through the database."
      >
        {!flags.ok ? (
          <Notice tone="error">{flags.error.message}</Notice>
        ) : (
          <ul className="divide-y divide-line">
            {flags.value.map((f) => (
              <li
                key={f.key}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex max-w-2xl flex-col gap-1">
                  <p className="flex items-center gap-2">
                    <code className="text-sm font-semibold text-ink">{f.key}</code>
                    <Badge tone={f.enabled ? "warning" : "neutral"}>
                      {f.enabled ? "On" : "Off"}
                    </Badge>
                  </p>
                  <p className="text-sm text-ink-muted">
                    {FLAG_NOTES[f.key] ?? f.description ?? ""}
                  </p>
                </div>
                <ActionForm
                  action={setFlagAction}
                  label={`Turn ${f.key} ${f.enabled ? "off" : "on"}`}
                  submit={f.enabled ? "Turn off" : "Turn on"}
                  variant="secondary"
                >
                  <input type="hidden" name="key" value={f.key} />
                  <input type="hidden" name="enabled" value={f.enabled ? "false" : "true"} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Administrative access"
        description="Who can do what, and how accounts are created."
      >
        <dl className="flex flex-col gap-4 text-sm">
          <Setting
            label="Public registration"
            value={<Badge tone="success">{REGISTRATION_OPEN ? "Open" : "Closed"}</Badge>}
            note="Closed in code and in Supabase Auth (enable_signup: false). Opening it needs your written approval after the security review; it cannot be switched on from this page."
          />
          <Setting
            label="Owner accounts"
            value={<Badge tone="neutral">Provisioned outside the app</Badge>}
            note={
              <>
                Owners are created or promoted with <code>npm run accounts:provision</code> on a
                machine that holds the service-role key (local stack only in this build). No page or
                API can grant the Owner role.
              </>
            }
          />
          <Setting
            label="Staff roles"
            value={
              <Link href="/owner/admins" className="font-semibold text-brand hover:underline">
                Administrators
              </Link>
            }
            note="Grant and revoke roles there. Nobody can change their own roles or status."
          />
          <Setting
            label="Real students"
            value={<Badge tone="success">Not permitted</Badge>}
            note="Synthetic accounts only (reserved domains). Real-student onboarding needs your approval and the full security review."
          />
        </dl>
      </Panel>

      <Panel title="Account and security">
        <dl className="flex flex-col gap-4 text-sm">
          <Setting
            label="Signed in as"
            value={<span className="text-ink">{user.email ?? "Unknown"}</span>}
          />
          <Setting
            label="Sessions"
            value={<Badge tone="neutral">Cookie session, refreshed on each request</Badge>}
            note="A role change applies on the next request. Suspending a student ends all of that student's sessions at once."
          />
          <Setting
            label="Two-factor authentication"
            value={<Badge tone="warning">Not enforced</Badge>}
            note="Supabase TOTP is available at no cost but is not wired into sign-in yet; it is required before real users (security review)."
          />
        </dl>
        <form action="/auth/signout" method="post" className="mt-5">
          <input type="hidden" name="scope" value="global" />
          <Button type="submit" variant="secondary">
            Sign out on every device
          </Button>
        </form>
      </Panel>
    </div>
  );
}

function Setting({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[220px_1fr] sm:gap-4">
      <dt className="font-medium text-ink">{label}</dt>
      <dd className="flex flex-col items-start gap-1">
        {value}
        {note ? <span className="text-ink-muted">{note}</span> : null}
      </dd>
    </div>
  );
}
