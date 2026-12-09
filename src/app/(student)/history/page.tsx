import type { Metadata } from "next";
import Link from "next/link";
import { Tag } from "@/components/student/Tag";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { attemptLabel } from "@/lib/student/activity";
import { formatDateTime, plural } from "@/lib/student/format";
import { requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "History" };

const TABS = [
  { key: "all", label: "All" },
  { key: "practice", label: "Practice" },
  { key: "tests", label: "Tests" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/** S-24: every practice set and test in the current study context, newest first. */
export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const session = await requireStudent("/history");
  const sp = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === sp.show) ? (sp.show as TabKey) : "all";
  const ctx = session.current;

  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="History" title="History" />
        <EmptyState
          icon="clock"
          title="No attempts yet"
          action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
        >
          Your practice sets and tests will be listed here.
        </EmptyState>
      </div>
    );

  const o = await loadContextOverview(session.client, ctx);
  const rows = o.attempts.filter(
    (a) => tab === "all" || (tab === "practice" ? a.mode === "practice" : a.mode === "exam"),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={`History · ${ctx.label}`}
        title="History"
        description="Your practice sets and timed tests in this exam, newest first."
      />
      <nav aria-label="Filter history" className="flex gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "all" ? "/history" : `/history?show=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium ${
              t.key === tab
                ? "border-brand bg-brand-soft text-brand-strong"
                : "border-line-strong text-ink-muted hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {o.attemptsFailed ? <Notice tone="error">Could not load your history.</Notice> : null}
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-muted px-4 py-8 text-center text-sm text-ink-muted">
          {tab === "tests"
            ? "No timed tests yet."
            : tab === "practice"
              ? "No practice sets yet."
              : "No practice sets or tests yet."}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {rows.map((a) => {
            const open = a.status === "in_progress";
            const href = open
              ? `/attempts/${a.id}`
              : a.mode === "exam"
                ? `/attempts/${a.id}/result`
                : `/attempts/${a.id}/summary`;
            return (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <Link
                    href={href}
                    className="font-medium text-ink hover:text-brand hover:underline"
                  >
                    {attemptLabel(a, o.names)}
                  </Link>
                  <span className="text-xs text-ink-muted">
                    {formatDateTime(a.submittedAt ?? a.startedAt)} ·{" "}
                    {plural(a.questionCount, "question")}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {open ? (
                    <Tag tone="accent">Unfinished</Tag>
                  ) : a.status === "expired" ? (
                    <Tag>Time over</Tag>
                  ) : null}
                  <span className="tabular text-sm text-ink">
                    {a.score !== null && a.maxScore !== null
                      ? `${a.score} / ${a.maxScore}`
                      : open
                        ? ""
                        : "No score"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {o.attempts.length >= 100 ? (
        <p className="text-xs text-ink-muted">Showing your latest 100 attempts.</p>
      ) : null}
    </div>
  );
}
