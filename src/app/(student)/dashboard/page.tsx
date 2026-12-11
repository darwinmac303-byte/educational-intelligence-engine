import type { Metadata } from "next";
import Link from "next/link";
import { EvidenceMeter } from "@/components/student/EvidenceMeter";
import { NextStepCard } from "@/components/student/NextStepCard";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Tag } from "@/components/student/Tag";
import { WeekCard } from "@/components/student/WeekCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { attemptLabel, chapterTouches, recentMistakes } from "@/lib/student/activity";
import { chapterEvidence } from "@/lib/student/evidence";
import { formatDateTime } from "@/lib/student/format";
import { nextStep, RECENT_DAYS } from "@/lib/student/next-step";
import { notesAccessFor } from "@/lib/study-notes/access";
import { requireStudent } from "@/server/student/context";
import { studyNotesEnabled, studyNotesManifest } from "@/server/study-notes";
import { StudySubjects } from "@/components/study/StudySubjects";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "Home" };

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Kolkata",
    }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** S-05: Home. One next step, this week, continue learning, recent results, coverage. */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const session = await requireStudent("/dashboard");
  const params = await searchParams;
  const name = session.profile?.displayName;
  const now = new Date();
  const ctx = session.current;

  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Home" title={name ? `Welcome, ${name}` : "Welcome"} />
        {session.enrollmentsFailed ? (
          <Notice tone="error">Could not load your exams.</Notice>
        ) : null}
        <EmptyState
          icon="spark"
          title="You haven't chosen an exam yet"
          action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
        >
          Choose CBSE, JEE or NEET and EIE shows the matching chapters, practice and tests. It takes
          a minute.
        </EmptyState>
      </div>
    );

  const o = await loadContextOverview(session.client, ctx);
  const chapters = o.syllabus.ok ? o.syllabus.value.chapters : [];
  const touches = chapterTouches(o.events);
  const stats = new Map((o.report?.chapters ?? []).map((c) => [c.code, c]));
  const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000);
  const mistakes = recentMistakes(o.events, since);
  const open = o.attempts.filter((a) => a.status === "in_progress");

  const step = nextStep({
    now,
    openAttempts: open.map((a) => ({
      id: a.id,
      title: attemptLabel(a, o.names),
      mode: a.mode,
      startedAt: new Date(a.startedAt),
      deadlineAt: a.deadlineAt ? new Date(a.deadlineAt) : null,
    })),
    chapters: chapters.map((c) => {
      const s = stats.get(c.code);
      return {
        code: c.code,
        name: c.name,
        href: c.href,
        lastAnsweredAt: touches.get(c.code)?.lastAnsweredAt ?? null,
        evidenceComplete: !!s && s.missing.items === 0 && s.missing.sessions === 0,
      };
    }),
    recentWrong: mistakes.length,
    syllabus: chapters.map((c) => ({
      code: c.code,
      name: c.name,
      href: c.href,
      answered: touches.get(c.code)?.answered ?? 0,
    })),
  });

  const continuing = [...touches.values()]
    .filter((t) => o.names.chapters.has(t.code))
    .sort((a, b) => (b.lastAnsweredAt?.getTime() ?? 0) - (a.lastAnsweredAt?.getTime() ?? 0))
    .slice(0, 3);
  const results = o.attempts.filter((a) => a.status !== "in_progress").slice(0, 4);
  const coverage = o.syllabus.ok
    ? o.syllabus.value.subjects.map((s) => {
        const codes = s.units.flatMap((u) => u.chapters.map((c) => c.code));
        return { ...s, practised: codes.filter((c) => touches.has(c)).length };
      })
    : [];
  const hrefByCode = new Map(chapters.map((c) => [c.code, c.href]));
  const firstRun = o.events.length === 0 && o.attempts.length === 0;
  const notesSubjects =
    studyNotesEnabled() && notesAccessFor(session.contexts).allowed
      ? studyNotesManifest().subjects
      : null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Home · ${ctx.label}`}
        title={name ? `${greeting(now)}, ${name}` : greeting(now)}
        description={
          ctx.targetYear ? (
            <>
              Preparing for {ctx.trackName} {ctx.targetYear}.
            </>
          ) : (
            <>Preparing for {ctx.trackName}.</>
          )
        }
      />
      {params.welcome ? <Notice tone="info">You are set up. Here is where to start.</Notice> : null}
      {!ctx.complete ? (
        <Notice tone="info">
          Set your class (9 to 12) in{" "}
          <Link href="/settings/profile" className="underline">
            Settings
          </Link>{" "}
          to see CBSE chapters.
        </Notice>
      ) : null}
      {o.activityFailed || o.attemptsFailed ? (
        <Notice tone="error">Some of your activity could not be loaded.</Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <NextStepCard step={step} />
        <WeekCard
          activity={o.events.flatMap((e) => (e.answeredAt ? [e.answeredAt] : []))}
          now={now.toISOString()}
        />
      </div>

      {notesSubjects ? <StudySubjects subjects={notesSubjects} /> : null}

      {firstRun ? (
        <section className="rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-sm leading-6 text-ink-muted">
          <h2 className="mb-1 text-base font-semibold text-ink">Not enough attempts yet</h2>
          Your progress, results and evidence appear here after your first practice set. EIE shows
          only what you have actually done: no estimates, ranks or predictions.
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section aria-labelledby="continue-heading" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 id="continue-heading" className="text-base font-semibold text-ink">
                Continue learning
              </h2>
              <Link href="/learn" className="text-sm font-medium text-brand hover:underline">
                All chapters
              </Link>
            </div>
            {continuing.length === 0 ? (
              <p className="text-sm text-ink-muted">No chapters practised yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {continuing.map((t) => {
                  const s = stats.get(t.code);
                  return (
                    <li key={t.code}>
                      <Link
                        href={hrefByCode.get(t.code) ?? "/learn"}
                        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-ink">
                            {o.names.chapters.get(t.code) ?? t.name}
                          </span>
                          {t.lastAnsweredAt ? (
                            <span className="text-xs text-ink-muted">
                              {formatDateTime(t.lastAnsweredAt)}
                            </span>
                          ) : null}
                        </span>
                        <EvidenceMeter
                          compact
                          evidence={chapterEvidence(
                            s ? { items: s.items, sessions: s.sessions, correct: s.correct } : null,
                          )}
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="results-heading" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 id="results-heading" className="text-base font-semibold text-ink">
                Recent results
              </h2>
              <Link href="/history" className="text-sm font-medium text-brand hover:underline">
                History
              </Link>
            </div>
            {results.length === 0 ? (
              <p className="text-sm text-ink-muted">Nothing finished yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {results.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={`/attempts/${a.id}/${a.mode === "exam" ? "result" : "summary"}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-surface-muted"
                    >
                      <span className="flex flex-col">
                        <span className="font-medium text-ink">{attemptLabel(a, o.names)}</span>
                        <span className="text-xs text-ink-muted">
                          {formatDateTime(a.submittedAt ?? a.startedAt)}
                        </span>
                      </span>
                      <span className="tabular text-sm font-semibold text-ink">
                        {a.score !== null ? `${a.score} / ${a.maxScore}` : "–"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {coverage.length > 0 ? (
        <section aria-labelledby="coverage-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="coverage-heading" className="text-base font-semibold text-ink">
              Syllabus coverage
            </h2>
            {o.syllabus.ok && o.syllabus.value.versionStatus === "draft" ? (
              <Tag tone="warning">Draft syllabus</Tag>
            ) : null}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {coverage.map((s) => (
              <li key={s.code}>
                <Link
                  href={s.href}
                  className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
                >
                  <SubjectMark code={s.code} name={s.name} />
                  <span className="tabular text-sm text-ink">
                    {s.practised} of {s.chapterCount} chapters practised
                  </span>
                  <span aria-hidden="true" className="h-1.5 rounded-full bg-surface-muted">
                    <span
                      className="block h-1.5 rounded-full bg-brand"
                      style={{
                        width: `${s.chapterCount ? (s.practised / s.chapterCount) * 100 : 0}%`,
                      }}
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted">
            A chapter counts once you have answered at least one question in it.
          </p>
        </section>
      ) : null}
    </div>
  );
}
