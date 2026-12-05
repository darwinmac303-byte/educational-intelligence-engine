import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { listFeatureFlags, PENDING_DECISIONS } from "@/server/platform";
import { createUserClient } from "@/server/supabase/server";
import { ADMIN_MODULES } from "./admin-nav";
import { guardAdminPage } from "./guard";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  const client = await createUserClient();
  const { access } = await guardAdminPage(client, "admin.access", "/admin");
  const flags = await listFeatureFlags(client);
  const modules = ADMIN_MODULES.filter(
    (m) => access.permissions.has(m.permission) && m.href !== "/admin",
  );
  const flag = (key: string) => (flags.ok ? flags.value.find((f) => f.key === key) : undefined);
  const ads = flag("ads.enabled");
  const fixtures = flag("content.fixtures_visible");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Control centre"
        title="Overview"
        description="Platform statistics, student activity, exam usage, content coverage and engine status arrive here in milestone PF-2, for staff holding overview.read. Figures will come from the database or committed evaluation results; where there is no data, this page will say so."
      />

      <section aria-labelledby="safety-heading" className="grid gap-4 sm:grid-cols-3">
        <h2 id="safety-heading" className="sr-only">
          Safety status
        </h2>
        <SafetyTile
          icon="cpu"
          label="External AI models"
          value="None in this build"
          detail="Fixed in code: no model gateway exists until decision G-2."
        />
        <SafetyTile
          icon="spark"
          label="Ads"
          value={ads ? (ads.enabled ? "On" : "Off") : "Unknown"}
          detail={
            ads ? "Feature flag ads.enabled (global kill switch)." : "Could not read the flag."
          }
        />
        <SafetyTile
          icon="lock"
          label="Synthetic fixture questions"
          value={fixtures ? (fixtures.enabled ? "Visible" : "Hidden") : "Unknown"}
          detail={
            fixtures
              ? "Feature flag content.fixtures_visible (non-production only)."
              : "Could not read the flag."
          }
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Panel
          title="Modules"
          description="What you can open now, what is planned, and the milestone that builds it."
        >
          {modules.length === 0 ? (
            <p className="text-sm text-ink-muted">No modules are available for your role yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {modules.map((m) => (
                <li key={m.href} className="flex items-center gap-3 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Icon name={m.icon} className="h-[18px] w-[18px]" />
                  </span>
                  <span className="flex-1 text-sm font-medium text-ink">
                    {m.unavailable ? m.label : <Link href={m.href}>{m.label}</Link>}
                  </span>
                  {m.unavailable ? (
                    <Badge tone={m.unavailable.kind === "blocked" ? "warning" : "neutral"}>
                      {m.unavailable.note}
                    </Badge>
                  ) : (
                    <Badge tone="success">Available</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Decisions waiting for you"
          description="Features that stay switched off until you decide."
        >
          <ul className="flex flex-col gap-4">
            {PENDING_DECISIONS.map((d) => (
              <li key={d.id} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="warning">Pending</Badge>
                  <span className="text-sm font-semibold text-ink">{d.title}</span>
                </div>
                <p className="text-sm text-ink-muted">Blocks: {d.blocks}</p>
                <p className="text-xs text-ink-muted">See {d.reference}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {!flags.ok ? <Notice tone="error">{flags.error.message}</Notice> : null}
    </div>
  );
}

function SafetyTile({
  icon,
  label,
  value,
  detail,
}: {
  icon: "lock" | "cpu" | "spark";
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="flex gap-4 rounded-2xl border border-line bg-surface p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
        <Icon name={icon} />
      </span>
      <div className="flex flex-col gap-0.5">
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="text-lg font-semibold text-ink">{value}</p>
        <p className="text-xs text-ink-muted">{detail}</p>
      </div>
    </div>
  );
}
