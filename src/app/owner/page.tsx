import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatTile } from "@/components/ui/StatTile";
import { Table, Td, Th } from "@/components/ui/Table";
import { getAdminExamTracks, getOverview, listAuditLog } from "@/server/admin";
import { can, type Access } from "@/server/authz";
import { listFeatureFlags, PENDING_DECISIONS } from "@/server/platform";
import { createUserClient } from "@/server/supabase/server";
import type { UserClient } from "@/server/supabase/types";
import { TRACK_STATUS_TEXT } from "./exams/track-status";
import { describeAudit, formatDateTime, shownCount, statusLabel } from "./format";
import { guardAdminPage } from "./guard";
import { PanelSkeleton, TilesSkeleton } from "./skeletons";

export const metadata: Metadata = { title: "Overview" };

/**
 * Console overview. The guard runs before anything streams, so a refused
 * visitor gets a real 404/403; each data section then loads in its own
 * Suspense boundary and shows only what the caller's permissions allow.
 */
export default async function OwnerOverviewPage() {
  const client = await createUserClient();
  const { access, user } = await guardAdminPage(client, "admin.access", "/owner");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Console"
        title="Overview"
        description="Live figures from the database. Synthetic (test and demo) accounts are always counted apart from real ones; real-student groups of fewer than five are hidden."
      />

      {can(access, "overview.read") ? (
        <Suspense fallback={<TilesSkeleton count={4} />}>
          <Figures client={client} />
        </Suspense>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-6">
          {can(access, "exams.read") ? (
            <Suspense fallback={<PanelSkeleton title="Examination tracks" />}>
              <Tracks client={client} withActivity={can(access, "overview.read")} />
            </Suspense>
          ) : null}
          {can(access, "audit.read") ? (
            <Suspense fallback={<PanelSkeleton title="Recent administrative activity" />}>
              <RecentActivity client={client} selfId={user.id} />
            </Suspense>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense fallback={<PanelSkeleton title="Safety switches" />}>
            <Safety client={client} />
          </Suspense>
          <Panel
            title="Decisions waiting for you"
            description="Features that stay off until the Owner decides."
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
          <QuickLinks access={access} />
        </div>
      </div>
    </div>
  );
}

async function Figures({ client }: { client: UserClient }) {
  const overview = await getOverview(client);
  if (!overview.ok) return <Notice tone="error">{overview.error.message}</Notice>;
  const d = overview.value;
  const published = d.questions.by_state.published ?? 0;
  const staff = d.accounts.real_staff + d.accounts.synthetic_staff;
  return (
    <section aria-labelledby="figures-heading" className="flex flex-col gap-3">
      <h2 id="figures-heading" className="sr-only">
        Platform figures
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Registered students"
          value={d.accounts.synthetic_students + (d.accounts.real_students ?? 0)}
          hint={`${d.accounts.real_students === null ? "Fewer than 5 (hidden)" : d.accounts.real_students.toLocaleString("en-IN")} real · ${d.accounts.synthetic_students.toLocaleString("en-IN")} synthetic. Confirmed accounts only.`}
        />
        <StatTile
          label="Administrators"
          value={staff}
          hint={`${d.accounts.real_staff} real · ${d.accounts.synthetic_staff} synthetic staff accounts (any staff role).`}
        />
        <StatTile
          label="Questions published"
          value={published}
          hint={`${d.questions.total.toLocaleString("en-IN")} in the bank, every state.`}
        />
        <StatTile
          label="Knowledge entries approved"
          value={d.knowledge.approved}
          hint={`${d.knowledge.total.toLocaleString("en-IN")} entries in total; approval is by two human reviewers.`}
        />
      </div>
    </section>
  );
}

async function Tracks({ client, withActivity }: { client: UserClient; withActivity: boolean }) {
  const [tracks, overview] = await Promise.all([
    getAdminExamTracks(client),
    withActivity ? getOverview(client) : Promise.resolve(null),
  ]);
  if (!tracks.ok) {
    return (
      <Panel title="Examination tracks">
        <Notice tone="error">{tracks.error.message}</Notice>
      </Panel>
    );
  }
  const activity = new Map(
    overview && overview.ok ? overview.value.tracks.map((t) => [t.code, t]) : [],
  );
  return (
    <Panel
      title="Examination tracks"
      description="Each track is separate: its own syllabus, pattern and marking. Active students are those who started an attempt in the last 7 days."
      action={
        <Link href="/owner/exams" className="text-sm font-semibold text-brand hover:underline">
          Manage
        </Link>
      }
    >
      <Table
        caption="Examination tracks"
        captionHidden
        numericColumns={[3, 4, 5]}
        head={["Track", "Status", "Syllabus", "Questions published", "Students", "Active (7 days)"]}
      >
        {tracks.value.map((t) => {
          const current = t.syllabus_versions.find((v) => v.is_current) ?? t.syllabus_versions[0];
          const a = activity.get(t.code);
          const status = TRACK_STATUS_TEXT[t.status];
          return (
            <tr key={t.code}>
              <Th>{t.name}</Th>
              <Td>
                <Badge tone={status.tone}>{status.label}</Badge>
              </Td>
              <Td>
                {current
                  ? `${current.exam_cycle} · ${statusLabel(current.status)}`
                  : "None recorded"}
              </Td>
              <Td numeric>{t.questions_published.toLocaleString("en-IN")}</Td>
              <Td numeric>
                {a ? `${shownCount(a.real_enrolled)} real · ${a.synthetic_enrolled} syn.` : "—"}
              </Td>
              <Td numeric>
                {a ? `${shownCount(a.real_active_7d)} real · ${a.synthetic_active_7d} syn.` : "—"}
              </Td>
            </tr>
          );
        })}
      </Table>
    </Panel>
  );
}

async function RecentActivity({ client, selfId }: { client: UserClient; selfId: string }) {
  const log = await listAuditLog(client, {});
  return (
    <Panel
      title="Recent administrative activity"
      description="From the append-only audit log."
      action={
        <Link href="/owner/audit" className="text-sm font-semibold text-brand hover:underline">
          Full log
        </Link>
      }
    >
      {!log.ok ? (
        <Notice tone="error">{log.error.message}</Notice>
      ) : log.value.entries.length === 0 ? (
        <EmptyState icon="database" title="No activity recorded yet" />
      ) : (
        <ol className="divide-y divide-line">
          {log.value.entries.slice(0, 8).map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"
            >
              <span className="text-sm text-ink">{describeAudit(e)}</span>
              <span className="text-xs text-ink-muted">
                {e.actorId === null
                  ? "System"
                  : e.actorId === selfId
                    ? "You"
                    : `Staff ${e.actorId.slice(0, 8)}`}{" "}
                · {formatDateTime(e.at)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

async function Safety({ client }: { client: UserClient }) {
  const flags = await listFeatureFlags(client);
  const flag = (key: string) => (flags.ok ? flags.value.find((f) => f.key === key) : undefined);
  const rows: { label: string; value: string; tone: "success" | "warning" | "neutral" }[] = [
    { label: "Public registration", value: "Closed", tone: "success" },
    { label: "External AI models", value: "None in this build", tone: "success" },
    {
      label: "Ads (ads.enabled)",
      value: flag("ads.enabled") ? (flag("ads.enabled")?.enabled ? "On" : "Off") : "Unknown",
      tone: flag("ads.enabled")?.enabled ? "warning" : "success",
    },
    {
      label: "Synthetic fixture questions",
      value: flag("content.fixtures_visible")
        ? flag("content.fixtures_visible")?.enabled
          ? "Visible"
          : "Hidden"
        : "Unknown",
      tone: "neutral",
    },
  ];
  return (
    <Panel title="Safety switches" description="Read live; the Owner changes them under Settings.">
      {!flags.ok ? <Notice tone="error">{flags.error.message}</Notice> : null}
      <dl className="divide-y divide-line">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-sm text-ink-muted">{r.label}</dt>
            <dd>
              <Badge tone={r.tone}>{r.value}</Badge>
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function QuickLinks({ access }: { access: Access }) {
  const links = [
    { href: "/owner/students", label: "Find a student", ok: can(access, "students.read_detail") },
    { href: "/owner/admins", label: "Manage administrators", ok: can(access, "roles.manage") },
    {
      href: "/owner/curriculum",
      label: "Browse the curriculum",
      ok: can(access, "curriculum.manage"),
    },
    { href: "/owner/content", label: "Content status", ok: can(access, "knowledge.read") },
  ].filter((l) => l.ok);
  if (links.length === 0) return null;
  return (
    <Panel title="Shortcuts">
      <ul className="flex flex-col gap-1">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="flex min-h-10 items-center text-sm font-medium text-brand hover:underline"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
