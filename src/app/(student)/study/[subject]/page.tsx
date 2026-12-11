import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/study/Breadcrumbs";
import { Tag } from "@/components/student/Tag";
import { Icon, type IconName } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { LEARNING_OPTIONS, optionHref, STUDY_BASE } from "@/lib/study-notes/navigation";
import { findSubject, requireNotesAccess } from "@/server/study-notes";

export const metadata: Metadata = { title: "Study" };

const OPTION_ICON: Record<string, IconName> = {
  notes: "file",
  "chapter-quiz": "list",
  "overall-quiz": "exam",
};

/** Step 2: the learning options for one subject. Only Short Notes works in this phase. */
export default async function SubjectOptionsPage({ params }: PageProps<"/study/[subject]">) {
  const { subject: code } = await params;
  await requireNotesAccess(`/study/${code}`);
  const subject = findSubject(code);
  if (!subject) notFound();

  return (
    <div className="flex flex-col gap-8">
      <Breadcrumbs items={[{ label: "Study", href: STUDY_BASE }, { label: subject.name }]} />
      <PageHeader
        eyebrow="Study · JEE"
        title={subject.name}
        description="Choose how you want to study."
      />
      <ul className="grid gap-4 md:grid-cols-3" aria-label="Learning options">
        {LEARNING_OPTIONS.map((option) => {
          const href = optionHref(subject.code, option);
          const body = (
            <>
              <span className="flex items-center justify-between gap-2">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${href ? "bg-brand-soft text-brand" : "bg-surface-muted text-ink-muted"}`}
                >
                  <Icon name={OPTION_ICON[option.key] ?? "file"} />
                </span>
                {href ? (
                  <Icon
                    name="chevronRight"
                    className="h-4 w-4 text-ink-muted group-hover:text-brand"
                  />
                ) : (
                  <Tag>Coming soon</Tag>
                )}
              </span>
              <span className={`text-lg font-semibold ${href ? "text-ink" : "text-ink-muted"}`}>
                {option.label}
              </span>
              <span className="text-sm text-ink-muted">
                {href
                  ? `${option.description} ${subject.chapters.length} chapters.`
                  : `${option.description} Not available yet.`}
              </span>
            </>
          );
          return (
            <li key={option.key}>
              {href ? (
                <Link
                  href={href}
                  className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-brand focus-visible:border-brand"
                >
                  {body}
                </Link>
              ) : (
                <div
                  aria-disabled="true"
                  data-option={option.key}
                  className="flex h-full flex-col gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-5"
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
