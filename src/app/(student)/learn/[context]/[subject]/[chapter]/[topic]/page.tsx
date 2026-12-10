import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { getContextSyllabus } from "@/server/student/syllabus";

export const metadata: Metadata = { title: "Topic" };

/** A syllabus topic. Practice is by chapter; topic notes wait for review. */
export default async function TopicPage({
  params,
}: PageProps<"/learn/[context]/[subject]/[chapter]/[topic]">) {
  const {
    context: slug,
    subject: subjectCode,
    chapter: chapterCode,
    topic: topicCode,
  } = await params;
  const session = await requireStudent(`/learn/${slug}/${subjectCode}/${chapterCode}/${topicCode}`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const syllabus = await getContextSyllabus(session.client, ctx);
  const chapter = syllabus.ok
    ? syllabus.value.chapters.find((c) => c.code === chapterCode && c.subjectCode === subjectCode)
    : undefined;
  const topic = chapter?.topics.find((t) => t.code === topicCode);
  if (!chapter || !topic) notFound();
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link href={`/learn/${ctx.slug}`} className="hover:text-ink hover:underline">
          Learn
        </Link>{" "}
        /{" "}
        <Link href={`/learn/${ctx.slug}/${subjectCode}`} className="hover:text-ink hover:underline">
          {chapter.subjectName}
        </Link>{" "}
        /{" "}
        <Link href={chapter.href} className="hover:text-ink hover:underline">
          {chapter.name}
        </Link>
      </nav>
      <PageHeader
        eyebrow={`${chapter.name} · topic`}
        title={topic.name}
        description="As worded in the syllabus."
      />
      <EmptyState
        icon="book"
        title="Topic notes are not available yet"
        action={<LinkButton href={chapter.href}>Back to the chapter</LinkButton>}
      >
        Notes appear only after expert review. Practice works by chapter: questions are not yet
        tagged reliably enough to practise a single topic.
      </EmptyState>
    </div>
  );
}
