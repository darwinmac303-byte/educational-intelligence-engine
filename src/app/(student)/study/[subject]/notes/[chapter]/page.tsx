import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/study/Breadcrumbs";
import { NotesStatus, NOTES_STATUS_LABEL } from "@/components/study/NotesStatus";
import { PdfViewer } from "@/components/study/PdfViewer";
import { Tag } from "@/components/student/Tag";
import { Icon } from "@/components/ui/Icon";
import {
  APPENDIX_SLUG,
  chapterHref,
  formatBytes,
  neighbours,
  notesFileHref,
  notesHref,
  STUDY_BASE,
  subjectHref,
} from "@/lib/study-notes/navigation";
import { findSubject, requireNotesAccess } from "@/server/study-notes";

export async function generateMetadata({
  params,
}: PageProps<"/study/[subject]/notes/[chapter]">): Promise<Metadata> {
  const { subject: code, chapter: slug } = await params;
  const chapter = findSubject(code)?.chapters.find((c) => c.slug === slug);
  return { title: chapter ? `${chapter.number}. ${chapter.title}` : "Short notes" };
}

/** Step 4: one chapter's notes: read in the page, download, or move to the next chapter. */
export default async function ChapterNotesPage({
  params,
}: PageProps<"/study/[subject]/notes/[chapter]">) {
  const { subject: code, chapter: slug } = await params;
  await requireNotesAccess(`/study/${code}/notes/${slug}`);
  const subject = findSubject(code);
  const chapter = subject?.chapters.find((c) => c.slug === slug);
  if (!subject || !chapter) notFound();
  const { index, previous, next } = neighbours(subject.chapters, slug);
  const fileHref = notesFileHref(subject.code, chapter.slug);
  const downloadHref = notesFileHref(subject.code, chapter.slug, true);

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        items={[
          { label: "Study", href: STUDY_BASE },
          { label: subject.name, href: subjectHref(subject.code) },
          { label: "Short notes", href: notesHref(subject.code) },
          { label: `Chapter ${chapter.number}` },
        ]}
      />
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <p className="text-xs font-semibold tracking-wider text-brand uppercase">
            {subject.name} · Chapter {chapter.number} of {subject.chapters.length}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {chapter.title}
          </h1>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
            <Tag tone="warning">{NOTES_STATUS_LABEL}</Tag>
            {chapter.scope === "advanced_only" ? <Tag tone="review">JEE Advanced only</Tag> : null}
            <span className="tabular">
              {chapter.pages} pages incl. cover · {formatBytes(chapter.bytes)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={downloadHref}
            download
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-strong hover:bg-brand-strong"
          >
            <Icon name="download" className="h-4 w-4" /> Download PDF
          </a>
          <Link
            href={notesHref(subject.code)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <Icon name="list" className="h-4 w-4" /> All chapters
          </Link>
        </div>
      </header>

      <NotesStatus compact appendixHref={notesFileHref(subject.code, APPENDIX_SLUG)} />

      <PdfViewer
        key={fileHref}
        src={fileHref}
        title={`Chapter ${chapter.number}: ${chapter.title}`}
        pageCount={chapter.pages}
        downloadHref={downloadHref}
      />

      <nav aria-label="Chapters" className="grid gap-3 sm:grid-cols-2">
        {previous ? (
          <Link
            href={chapterHref(subject.code, previous.slug)}
            rel="prev"
            className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
          >
            <Icon
              name="chevronLeft"
              className="h-5 w-5 shrink-0 text-ink-muted group-hover:text-brand"
            />
            <span className="flex flex-col">
              <span className="text-xs text-ink-muted">Previous chapter</span>
              <span className="font-medium text-ink">
                {previous.number}. {previous.title}
              </span>
            </span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        {next ? (
          <Link
            href={chapterHref(subject.code, next.slug)}
            rel="next"
            className="group flex items-center justify-end gap-3 rounded-2xl border border-line bg-surface p-4 text-right hover:border-brand"
          >
            <span className="flex flex-col">
              <span className="text-xs text-ink-muted">Next chapter</span>
              <span className="font-medium text-ink">
                {next.number}. {next.title}
              </span>
            </span>
            <Icon
              name="chevronRight"
              className="h-5 w-5 shrink-0 text-ink-muted group-hover:text-brand"
            />
          </Link>
        ) : (
          <Link
            href={notesHref(subject.code)}
            className="flex items-center justify-end gap-3 rounded-2xl border border-line bg-surface p-4 text-right hover:border-brand"
          >
            <span className="flex flex-col">
              <span className="text-xs text-ink-muted">Last chapter of {subject.name}</span>
              <span className="font-medium text-ink">Back to the chapter list</span>
            </span>
          </Link>
        )}
      </nav>
      <p className="tabular text-xs text-ink-muted">
        Source: {subject.source.file}, pages {chapter.sourcePages.first}–{chapter.sourcePages.last}{" "}
        ({subject.source.version}, {subject.source.draftedOn}). Chapter {index + 1} of{" "}
        {subject.chapters.length}.
      </p>
    </div>
  );
}
