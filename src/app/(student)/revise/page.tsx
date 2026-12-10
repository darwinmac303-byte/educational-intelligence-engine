import type { Metadata } from "next";
import Link from "next/link";
import { BookmarkList } from "@/components/student/BookmarkList";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { mistakeGroups } from "@/lib/student/activity";
import { formatDate, plural } from "@/lib/student/format";
import { readStartError, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";
import { startAttemptAction } from "../practice/actions";

export const metadata: Metadata = { title: "Revise" };

/** S-23: mistakes to revise (from the student's own answers) and device-local bookmarks, in the current context. */
export default async function RevisePage({ searchParams }: PageProps<"/revise">) {
  const session = await requireStudent("/revise");
  const sp = await searchParams;
  const error = await readStartError(typeof sp.failed === "string" ? sp.failed : undefined);
  const ctx = session.current;

  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Revise" title="Revise" />
        <EmptyState
          icon="refresh"
          title="Nothing to revise yet"
          action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
        >
          Choose your exam and practise; questions you get wrong collect here.
        </EmptyState>
      </div>
    );

  const o = await loadContextOverview(session.client, ctx);
  const groups = mistakeGroups(o.events);
  const toRevise = groups.filter((g) => g.open > 0);
  const fixedOnly = groups.filter((g) => g.open === 0);
  const chapterCodes = o.syllabus.ok ? o.syllabus.value.chapters.map((c) => c.code) : [];
  const chapterHref = new Map(
    o.syllabus.ok ? o.syllabus.value.chapters.map((c) => [c.code, c.href]) : [],
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Revise · ${ctx.label}`}
        title="Revise"
        description="Questions you got wrong, by chapter, and the questions you bookmarked."
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {o.activityFailed ? <Notice tone="error">Could not load your answers.</Notice> : null}

      <section aria-labelledby="mistakes" className="flex flex-col gap-3">
        <h2 id="mistakes" className="text-base font-semibold text-ink">
          Mistakes to revise
        </h2>
        {toRevise.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-muted px-4 py-6 text-center text-sm text-ink-muted">
            {groups.length === 0
              ? "No mistakes yet. Questions you answer wrong in practice or tests will appear here."
              : "Nothing open: you answered every question you got wrong correctly on a later try."}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {toRevise.map((g) => (
              <li
                key={g.chapterCode}
                className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <SubjectMark
                    code={g.subjectCode}
                    name={o.names.subjects.get(g.subjectCode) ?? g.subjectCode}
                  />
                  <Link
                    href={chapterHref.get(g.chapterCode) ?? "/learn"}
                    className="font-semibold text-ink hover:text-brand hover:underline"
                  >
                    {o.names.chapters.get(g.chapterCode) ?? g.chapterName}
                  </Link>
                  <span className="text-sm text-ink-muted">
                    {plural(g.open, "question")} still wrong
                    {g.fixed > 0 ? ` · ${g.fixed} fixed` : ""} · last on {formatDate(g.lastWrongAt)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <LinkButton
                    href={`/attempts/${g.latestAttemptId}/review?show=incorrect`}
                    variant="secondary"
                  >
                    Review mistakes
                  </LinkButton>
                  <form action={startAttemptAction}>
                    <input type="hidden" name="track" value={ctx.trackCode} />
                    <input type="hidden" name="mode" value="practice" />
                    <input type="hidden" name="chapter" value={g.chapterCode} />
                    <input type="hidden" name="count" value="10" />
                    <input type="hidden" name="returnTo" value="/revise" />
                    <Button type="submit">
                      Practise chapter
                      <span className="sr-only">
                        {" "}
                        {o.names.chapters.get(g.chapterCode) ?? g.chapterName}
                      </span>
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-ink-muted">
          A practice set picks questions from the whole chapter. Retrying only the questions you got
          wrong is not available yet.
        </p>
        {fixedOnly.length > 0 ? (
          <p className="text-sm text-ink-muted">
            Fixed on a later try:{" "}
            {fixedOnly.map((g) => o.names.chapters.get(g.chapterCode) ?? g.chapterName).join(", ")}.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="bookmarks" className="flex flex-col gap-3">
        <h2 id="bookmarks" className="text-base font-semibold text-ink">
          Bookmarks
        </h2>
        <BookmarkList trackCode={ctx.trackCode} chapterCodes={chapterCodes} />
      </section>
    </div>
  );
}
