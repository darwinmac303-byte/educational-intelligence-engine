import Link from "next/link";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Tag } from "@/components/student/Tag";
import { Icon } from "@/components/ui/Icon";
import type { StudyNotesSubject } from "@/lib/study-notes/manifest";
import { STUDY_BASE, subjectHref } from "@/lib/study-notes/navigation";
import { NOTES_STATUS_LABEL } from "./NotesStatus";

/** Home's way into Study: pick a subject (then its learning options). */
export function StudySubjects({ subjects }: { subjects: readonly StudyNotesSubject[] }) {
  return (
    <section aria-labelledby="study-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="study-heading" className="text-base font-semibold text-ink">
            Study by subject
          </h2>
          <Tag tone="warning">Short notes preview · {NOTES_STATUS_LABEL}</Tag>
        </div>
        <Link href={STUDY_BASE} className="text-sm font-medium text-brand hover:underline">
          All subjects
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-3">
        {subjects.map((s) => (
          <li key={s.code}>
            <Link
              href={subjectHref(s.code)}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
            >
              <span className="flex flex-col gap-1">
                <SubjectMark code={s.code} name={s.name} />
                <span className="tabular text-xs text-ink-muted">
                  Short notes · {s.chapters.length} chapters
                </span>
              </span>
              <Icon name="chevronRight" className="h-4 w-4 text-ink-muted group-hover:text-brand" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
