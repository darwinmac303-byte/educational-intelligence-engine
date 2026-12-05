import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatTile } from "@/components/ui/StatTile";
import { Table, Td, Th } from "@/components/ui/Table";
import { getOverview, type Overview } from "@/server/admin";
import { can } from "@/server/authz";
import { listFeatureFlags, PENDING_DECISIONS } from "@/server/platform";
import { createUserClient } from "@/server/supabase/server";
import { ADMIN_MODULES } from "./admin-nav";
import { shownCount } from "./format";
import { guardAdminPage } from "./guard";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  const client = await createUserClient();
  const { access } = await guardAdminPage(client, "admin.access", "/admin");
  const [flags, overview] = await Promise.all([
    listFeatureFlags(client),
    can(access, "overview.read") ? getOverview(client) : Promise.resolve(null),
  ]);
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
        description="Figures come straight from the database. Synthetic (test and demo) accounts are always counted apart from real ones. Real-student figures count students, never attempts; groups of fewer than five are hidden, and so is one more cell when needed, so a hidden figure cannot be worked out from the others."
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

      {overview === null ? null : overview.ok ? (
        <OverviewFigures data={overview.value} />
      ) : (
        <Notice tone="error">{overview.error.message}</Notice>
      )}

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

function OverviewFigures({ data }: { data: Overview }) {
  const published = data.questions.by_state.published ?? 0;
  return (
    <>
      <section aria-labelledby="figures-heading" className="flex flex-col gap-4">
        <h2 id="figures-heading" className="text-base font-semibold text-ink">
          Platform figures
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="Real students"
            value={
              data.accounts.real_students === null ? "Fewer than 5" : data.accounts.real_students
            }
            hint="Confirmed accounts only. Real student data is not permitted before your approval."
          />
          <StatTile
            label="Synthetic students"
            value={data.accounts.synthetic_students}
            hint="Test and demo accounts on reserved domains."
          />
          <StatTile
            label="Questions in the bank"
            value={data.questions.total}
            hint={`${published.toLocaleString("en-IN")} published`}
          />
          <StatTile
            label="Knowledge Layer entries"
            value={data.knowledge.total}
            hint={`${data.knowledge.approved.toLocaleString("en-IN")} approved by human reviewers`}
          />
        </div>
      </section>

      <Panel
        title="Exam-wise activity"
        description="Students enrolled, and students who started an attempt in the last 7 days. Attempt counts are shown for synthetic accounts only."
      >
        <Table
          caption="Enrolments and recent attempts by exam track"
          captionHidden
          numericColumns={[1, 2, 3, 4, 5]}
          head={[
            "Track",
            "Real students enrolled",
            "Real students active (7 days)",
            "Synthetic enrolled",
            "Synthetic active (7 days)",
            "Synthetic attempts (7 days)",
          ]}
        >
          {data.tracks.map((t) => (
            <tr key={t.code}>
              <Th>{t.name}</Th>
              <Td numeric>{shownCount(t.real_enrolled)}</Td>
              <Td numeric>{shownCount(t.real_active_7d)}</Td>
              <Td numeric>{shownCount(t.synthetic_enrolled)}</Td>
              <Td numeric>{shownCount(t.synthetic_active_7d)}</Td>
              <Td numeric>{shownCount(t.synthetic_attempts_7d)}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
