import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Tag } from "@/components/student/Tag";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterTouches } from "@/lib/student/activity";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "Learn" };

/** S-06: the subjects of one study context. */
export default async function LearnHub({ params }: PageProps<"/learn/[context]">) {
  const { context: slug } = await params;
  const session = await requireStudent(`/learn/${slug}`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const o = await loadContextOverview(session.client, ctx);
  const touches = chapterTouches(o.events);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Learn · ${ctx.label}`}
        title="Subjects and chapters"
        description="The syllabus for your exam, chapter by chapter, with how much you have practised each."
      />
      {o.syllabus.ok && o.syllabus.value.versionStatus === "draft" ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <Tag tone="warning">Draft syllabus</Tag>
          From {o.syllabus.value.examCycle}. It has not been confirmed against the official
          documents yet.
        </p>
      ) : null}
      {!o.syllabus.ok ? (
        <EmptyState icon="book" title="No syllabus yet">
          {o.syllabus.error.message}
        </EmptyState>
      ) : o.syllabus.value.subjects.length === 0 ? (
        <EmptyState
          icon="book"
          title={ctx.complete ? `No chapters for ${ctx.label} yet` : "Set your class first"}
        >
          {ctx.complete
            ? "The syllabus for this context has not been added yet."
            : "CBSE chapters follow your class. Set it in Settings › Profile."}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {o.syllabus.value.subjects.map((s) => {
            const codes = s.units.flatMap((u) => u.chapters.map((c) => c.code));
            const practised = codes.filter((c) => touches.has(c)).length;
            return (
              <li key={s.code}>
                <Link
                  href={s.href}
                  className="group flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-brand"
                >
                  <div className="flex items-center justify-between">
                    <SubjectMark code={s.code} name={s.name} />
                    <Icon
                      name="chevronRight"
                      className="h-4 w-4 text-ink-muted group-hover:text-brand"
                    />
                  </div>
                  <p className="tabular text-sm text-ink-muted">
                    {s.units.length} units · {s.chapterCount} chapters · {practised} practised
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {s.units.slice(0, 4).map((u) => (
                      <li
                        key={u.code}
                        className="rounded-md bg-surface-muted px-2 py-0.5 text-xs text-ink-muted"
                      >
                        {u.name}
                      </li>
                    ))}
                    {s.units.length > 4 ? (
                      <li className="px-1 text-xs text-ink-muted">+{s.units.length - 4} more</li>
                    ) : null}
                  </ul>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        href={`/learn/${ctx.slug}/formulas`}
        className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline"
      >
        <Icon name="file" className="h-4 w-4" /> Formula sheets
      </Link>
    </div>
  );
}
