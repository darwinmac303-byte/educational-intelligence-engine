import type { Metadata } from "next";
import Link from "next/link";
import { NotesStatus } from "@/components/study/NotesStatus";
import { SubjectMark } from "@/components/student/SubjectMark";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { subjectHref } from "@/lib/study-notes/navigation";
import { requireNotesReader, studyNotesManifest } from "@/server/study-notes";

export const metadata: Metadata = { title: "Study" };

/** Step 1: choose a subject. */
export default async function StudyPage() {
  const { allowed } = await requireNotesReader("/study");
  if (!allowed)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Study" title="Study by subject" />
        <EmptyState
          icon="book"
          title="Short notes are for JEE students"
          action={
            <LinkButton href="/settings/exams" variant="secondary">
              Your exams
            </LinkButton>
          }
        >
          The short notes are written for JEE Main and JEE Advanced. Notes for your exam are not
          available yet.
        </EmptyState>
      </div>
    );

  const { subjects } = studyNotesManifest();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Study · JEE Main and JEE Advanced"
        title="Choose a subject"
        description="Pick a subject, then choose how you want to study it."
      />
      <ul className="grid gap-4 sm:grid-cols-3" aria-label="Subjects">
        {subjects.map((s) => (
          <li key={s.code}>
            <Link
              href={subjectHref(s.code)}
              className="group flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-brand focus-visible:border-brand"
            >
              <span className="flex items-center justify-between">
                <SubjectMark code={s.code} name={s.name} />
                <Icon
                  name="chevronRight"
                  className="h-4 w-4 text-ink-muted group-hover:text-brand"
                />
              </span>
              <span className="text-lg font-semibold text-ink">{s.name}</span>
              <span className="tabular text-sm text-ink-muted">
                {s.chapters.length} chapters of short notes
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <NotesStatus />
    </div>
  );
}
