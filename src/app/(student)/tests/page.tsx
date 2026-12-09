import type { Metadata } from "next";
import Link from "next/link";
import { Tag } from "@/components/student/Tag";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { PRACTICE_FORMAT_DETAIL, PRACTICE_FORMAT_LABEL } from "@/lib/student/content-label";
import { formatClock, formatDateTime } from "@/lib/student/format";
import { TEST_FORMATS } from "@/lib/student/tests";
import { getOfficialMarking, listAttempts } from "@/server/exams";
import { requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Tests" };

/** S-15: timed tests in the current context. Full mocks are shown as not available, with the reason. */
export default async function TestsPage() {
  const session = await requireStudent("/tests");
  const ctx = session.current;
  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Tests" title="Tests" />
        <EmptyState
          icon="exam"
          title="Choose your exam first"
          action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
        >
          Tests follow the exam you are preparing for.
        </EmptyState>
      </div>
    );

  const [marking, attempts] = await Promise.all([
    getOfficialMarking(session.client, ctx.trackCode),
    listAttempts(session.client, { track: ctx.trackCode, mode: "exam", limit: 20 }),
  ]);
  const available = marking.ok && marking.value.length > 0;
  const now = new Date().getTime();
  const open = attempts.ok
    ? attempts.value.filter(
        (a) =>
          a.status === "in_progress" && (!a.deadlineAt || new Date(a.deadlineAt).getTime() > now),
      )
    : [];
  const done = attempts.ok
    ? attempts.value.filter((a) => a.status !== "in_progress").slice(0, 6)
    : [];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Tests"
        title="Timed tests"
        description={<>Timed tests for {ctx.label}, with answers revealed only after you submit.</>}
      />
      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <Tag tone="accent">{PRACTICE_FORMAT_LABEL}</Tag>
        {PRACTICE_FORMAT_DETAIL}
      </p>

      {open.length > 0 ? (
        <section aria-labelledby="open-tests" className="flex flex-col gap-3">
          <h2 id="open-tests" className="text-base font-semibold text-ink">
            In progress
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {open.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-warning bg-warning-soft p-4"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-ink">{a.title}</span>
                  <span className="text-xs text-ink">
                    {a.deadlineAt
                      ? `About ${formatClock(new Date(a.deadlineAt).getTime() - now)} left`
                      : "In progress"}
                  </span>
                </div>
                <LinkButton href={`/attempts/${a.id}`}>Resume</LinkButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!marking.ok ? (
        <Notice tone="error">{marking.error.message}</Notice>
      ) : !available ? (
        <EmptyState
          icon="lock"
          title={`Timed tests are not available for ${ctx.trackName} yet`}
          action={
            <LinkButton href="/practice" variant="secondary">
              Go to practice
            </LinkButton>
          }
        >
          No official exam pattern is loaded for this track yet, so EIE cannot mark a timed test the
          way the exam would. Untimed practice is available.
        </EmptyState>
      ) : (
        <section aria-labelledby="formats" className="flex flex-col gap-3">
          <h2 id="formats" className="text-base font-semibold text-ink">
            Start a test
          </h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {TEST_FORMATS.map((t) => (
              <li key={t.key}>
                <Link
                  href={`/tests/${t.key}`}
                  className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-brand"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <Icon name="exam" />
                  </span>
                  <span className="text-base font-semibold text-ink group-hover:text-brand">
                    {t.title}
                  </span>
                  <span className="text-sm text-ink-muted">{t.summary}</span>
                  <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-brand">
                    Instructions <Icon name="arrow" className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="mocks"
        className="flex flex-col gap-2 rounded-2xl border border-dashed border-line-strong bg-surface-muted p-5"
      >
        <h2 id="mocks" className="flex items-center gap-2 text-base font-semibold text-ink">
          <Icon name="lock" className="h-4 w-4" /> Full-length mock tests
        </h2>
        <p className="text-sm text-ink-muted">
          Not available yet. A full mock needs the exam&apos;s confirmed pattern (sections, question
          counts, timing) and an active exam configuration approved by the EIE owner. EIE will not
          imitate an official paper before then.
        </p>
      </section>

      <section aria-labelledby="past-tests" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 id="past-tests" className="text-base font-semibold text-ink">
            Recent results
          </h2>
          <Link href="/history" className="text-sm font-medium text-brand hover:underline">
            All history
          </Link>
        </div>
        {done.length === 0 ? (
          <p className="text-sm text-ink-muted">No submitted tests yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {done.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <Link
                  href={`/attempts/${a.id}/result`}
                  className="font-medium text-ink hover:text-brand hover:underline"
                >
                  {a.title}
                </Link>
                <span className="tabular text-sm text-ink-muted">
                  {a.score !== null ? `${a.score} / ${a.maxScore}` : "Not scored"} ·{" "}
                  {formatDateTime(a.submittedAt ?? a.startedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
