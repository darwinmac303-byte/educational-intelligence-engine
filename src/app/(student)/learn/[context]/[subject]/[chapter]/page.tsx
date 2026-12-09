import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChapterView, type ChapterTab } from "@/components/student/views/ChapterView";
import { Button } from "@/components/ui/Button";
import { attemptLabel, chapterTouches } from "@/lib/student/activity";
import { chapterEvidence } from "@/lib/student/evidence";
import { formatDateTime } from "@/lib/student/format";
import { getOfficialMarking } from "@/server/exams";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";
import { startAttemptAction } from "../../../../practice/actions";

export const metadata: Metadata = { title: "Chapter" };

/** S-08: one chapter, its evidence, history and syllabus scope. */
export default async function ChapterPage({
  params,
  searchParams,
}: PageProps<"/learn/[context]/[subject]/[chapter]">) {
  const { context: slug, subject: subjectCode, chapter: chapterCode } = await params;
  const path = `/learn/${slug}/${subjectCode}/${chapterCode}`;
  const session = await requireStudent(path);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const [o, marking] = await Promise.all([
    loadContextOverview(session.client, ctx),
    getOfficialMarking(session.client, ctx.trackCode),
  ]);
  const subject = o.syllabus.ok
    ? o.syllabus.value.subjects.find((s) => s.code === subjectCode)
    : undefined;
  const chapter = subject?.units.flatMap((u) => u.chapters).find((c) => c.code === chapterCode);
  if (!subject || !chapter) notFound();

  const tabParam = (await searchParams).tab;
  const tab: ChapterTab = tabParam === "notes" || tabParam === "formulas" ? tabParam : "overview";
  const stats = o.report?.chapters.find((c) => c.code === chapter.code);
  const touch = chapterTouches(o.events).get(chapter.code);
  const history = o.attempts
    .filter((a) => a.scope.chapter === chapter.code)
    .slice(0, 8)
    .map((a) => ({
      id: a.id,
      href:
        a.status === "in_progress"
          ? `/attempts/${a.id}`
          : `/attempts/${a.id}/${a.mode === "exam" ? "result" : "summary"}`,
      label: attemptLabel(a, o.names),
      when:
        a.status === "in_progress" ? "In progress" : formatDateTime(a.submittedAt ?? a.startedAt),
      score:
        a.score !== null
          ? `${a.score} / ${a.maxScore}`
          : a.status === "in_progress"
            ? "Resume"
            : "–",
    }));

  return (
    <ChapterView
      basePath={path}
      contextLabel={ctx.label}
      learnHref={`/learn/${ctx.slug}`}
      subject={{ code: subject.code, name: subject.name, href: subject.href }}
      chapter={chapter}
      draftSyllabus={
        o.syllabus.ok && o.syllabus.value.versionStatus === "draft"
          ? o.syllabus.value.examCycle
          : null
      }
      evidence={chapterEvidence(
        stats ? { items: stats.items, sessions: stats.sessions, correct: stats.correct } : null,
      )}
      answered={touch?.answered ?? 0}
      correct={touch?.correct ?? 0}
      history={history}
      tab={tab}
      testHref={
        marking.ok && marking.value.length > 0 ? `/tests/chapter?chapter=${chapter.code}` : null
      }
      practice={
        <form action={startAttemptAction}>
          <input type="hidden" name="track" value={ctx.trackCode} />
          <input type="hidden" name="mode" value="practice" />
          <input type="hidden" name="chapter" value={chapter.code} />
          <input type="hidden" name="count" value="10" />
          <input type="hidden" name="returnTo" value="/practice" />
          <Button type="submit">Practise this chapter</Button>
        </form>
      }
    />
  );
}
