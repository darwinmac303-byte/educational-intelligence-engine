import type { Metadata } from "next";
import Link from "next/link";
import { SelectField } from "@/components/student/SelectField";
import { Tag } from "@/components/student/Tag";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { attemptsInContext } from "@/lib/student/activity";
import { formatDateTime, plural } from "@/lib/student/format";
import { listAttempts } from "@/server/exams";
import { readStartError, requireStudent } from "@/server/student/context";
import { getContextSyllabus } from "@/server/student/syllabus";
import { startAttemptAction } from "./actions";

export const metadata: Metadata = { title: "Practice" };

/** S-11: start a practice set in the current study context, or resume one. */
export default async function PracticePage({
  searchParams,
}: {
  searchParams: Promise<{ failed?: string; chapter?: string; subject?: string }>;
}) {
  const session = await requireStudent("/practice");
  const params = await searchParams;
  const error = await readStartError(params.failed);
  const ctx = session.current;

  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Practice" title="Practice" />
        <EmptyState
          icon="target"
          title="Choose your exam first"
          action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
        >
          Practice follows the exam you are preparing for, so questions never mix between CBSE, JEE
          and NEET.
        </EmptyState>
      </div>
    );

  const [syllabus, attempts] = await Promise.all([
    getContextSyllabus(session.client, ctx),
    listAttempts(session.client, { track: ctx.trackCode, mode: "practice", limit: 20 }),
  ]);
  const subjects = syllabus.ok ? syllabus.value.subjects : [];
  // A CBSE context is one class: list only that class's chapter sets.
  const mine = attempts.ok
    ? attemptsInContext(
        attempts.value,
        ctx,
        new Set(syllabus.ok ? syllabus.value.chapters.map((c) => c.code) : []),
      )
    : [];
  const open = mine.filter((a) => a.status === "in_progress");
  const recent = mine.filter((a) => a.status !== "in_progress").slice(0, 5);
  const cbse = ctx.trackCode === "CBSE";
  const chosenChapter = syllabus.ok
    ? syllabus.value.chapters.find((c) => c.code === params.chapter)
    : undefined;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Practice"
        title="Practice"
        description={<>Untimed practice for {ctx.label}. Check each answer as you go.</>}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Notice tone="info">
        Questions here are synthetic development items, not official exam questions, and they have
        not been reviewed yet.
      </Notice>

      {open.length > 0 ? (
        <section aria-labelledby="open-heading" className="flex flex-col gap-3">
          <h2 id="open-heading" className="text-base font-semibold text-ink">
            Unfinished
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {open.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-ink">{a.title}</span>
                  <span className="text-xs text-ink-muted">
                    Started {formatDateTime(a.startedAt)} · {plural(a.questionCount, "question")}
                  </span>
                </div>
                <LinkButton href={`/attempts/${a.id}`} variant="secondary">
                  Resume
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        aria-labelledby="start-heading"
        className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="start-heading" className="text-lg font-semibold text-ink">
          Start a practice set
        </h2>
        {!syllabus.ok ? (
          <p className="mt-2 text-sm text-ink-muted">{syllabus.error.message}</p>
        ) : subjects.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">
            {cbse && !ctx.classLevel
              ? "Set your class (9 to 12) in Settings to practise CBSE chapters."
              : `There is no syllabus content for ${ctx.label} yet.`}
          </p>
        ) : (
          <form action={startAttemptAction} className="mt-4 grid gap-4 md:grid-cols-2">
            <input type="hidden" name="track" value={ctx.trackCode} />
            <input type="hidden" name="mode" value="practice" />
            <input type="hidden" name="returnTo" value="/practice" />
            {cbse ? null : (
              <SelectField label="Subject" name="subject" defaultValue={params.subject ?? ""}>
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
            )}
            <SelectField
              label="Chapter"
              name="chapter"
              defaultValue={chosenChapter?.code ?? ""}
              required={cbse}
              hint={
                cbse
                  ? `CBSE practice is by chapter, so it stays within Class ${ctx.classLevel}.`
                  : "Optional. A chapter narrows the set to that chapter only."
              }
            >
              <option value="">{cbse ? "Choose a chapter" : "Any chapter"}</option>
              {subjects.map((s) => (
                <optgroup key={s.code} label={s.name}>
                  {s.units
                    .flatMap((u) => u.chapters)
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </SelectField>
            <Field
              label="Number of questions"
              name="count"
              type="number"
              min={1}
              max={50}
              defaultValue={10}
              required
            />
            <div className="flex items-end">
              <Button type="submit" className="w-full md:w-auto">
                Start
              </Button>
            </div>
          </form>
        )}
        {syllabus.ok && syllabus.value.versionStatus === "draft" ? (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <Tag tone="warning">Draft syllabus</Tag>
            Chapters come from {syllabus.value.examCycle}, which has not been confirmed yet.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="recent-heading" className="text-base font-semibold text-ink">
            Recent practice
          </h2>
          <Link href="/history" className="text-sm font-medium text-brand hover:underline">
            All history
          </Link>
        </div>
        {!attempts.ok ? (
          <Notice tone="error">{attempts.error.message}</Notice>
        ) : recent.length === 0 ? (
          <p className="text-sm text-ink-muted">No finished practice sets yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {recent.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <Link
                  href={`/attempts/${a.id}/summary`}
                  className="font-medium text-ink hover:text-brand hover:underline"
                >
                  {a.title}
                </Link>
                <span className="tabular text-sm text-ink-muted">
                  {a.score !== null ? `${a.score} / ${a.maxScore}` : "No score"} ·{" "}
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
