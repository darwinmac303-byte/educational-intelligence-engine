import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/study/Breadcrumbs";
import { NotesStatus, NOTES_STATUS_LABEL } from "@/components/study/NotesStatus";
import { Tag } from "@/components/student/Tag";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  APPENDIX_SLUG,
  chapterHref,
  formatBytes,
  notesFileHref,
  STUDY_BASE,
  subjectHref,
} from "@/lib/study-notes/navigation";
import { findSubject, requireNotesAccess } from "@/server/study-notes";

export const metadata: Metadata = { title: "Short notes" };

/** Step 3: choose a chapter of the subject's short notes. */
export default async function NotesChaptersPage({ params }: PageProps<"/study/[subject]/notes">) {
  const { subject: code } = await params;
  await requireNotesAccess(`/study/${code}/notes`);
  const subject = findSubject(code);
  if (!subject) notFound();
  const chapters = [...subject.chapters].sort((a, b) => a.order - b.order);

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        items={[
          { label: "Study", href: STUDY_BASE },
          { label: subject.name, href: subjectHref(subject.code) },
          { label: "Short notes" },
        ]}
      />
      <PageHeader
        eyebrow={`${subject.name} · Short notes`}
        title="Choose a chapter"
        description={`${chapters.length} chapters in JEE Main 2027 syllabus order. The draft's own tags mark JEE Advanced-only material; reviewers have not confirmed them yet.`}
      />
      <NotesStatus appendixHref={notesFileHref(subject.code, APPENDIX_SLUG)} />
      <ol
        aria-label="Chapter list"
        className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface"
      >
        {chapters.map((c) => (
          <li key={c.id}>
            <Link
              href={chapterHref(subject.code, c.slug)}
              className="group flex items-center gap-4 px-4 py-4 hover:bg-surface-muted focus-visible:bg-surface-muted sm:px-5"
            >
              <span
                aria-hidden="true"
                className="tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-sm font-semibold text-brand-strong"
              >
                {c.number}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium text-ink">
                  <span className="sr-only">Chapter {c.number}: </span>
                  {c.title}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                  <Tag tone="warning">{NOTES_STATUS_LABEL}</Tag>
                  {c.scope === "advanced_only" ? <Tag tone="review">JEE Advanced only</Tag> : null}
                  <span className="tabular">
                    Notes available · {c.pages - 1} {c.pages - 1 === 1 ? "page" : "pages"} · PDF{" "}
                    {formatBytes(c.bytes)}
                  </span>
                </span>
              </span>
              <span className="hidden text-sm font-medium text-brand sm:inline">Read notes</span>
              <Icon
                name="chevronRight"
                className="h-4 w-4 shrink-0 text-ink-muted group-hover:text-brand"
              />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
