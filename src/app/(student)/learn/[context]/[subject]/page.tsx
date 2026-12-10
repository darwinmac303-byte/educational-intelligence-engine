import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EvidenceMeter } from "@/components/student/EvidenceMeter";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Tag } from "@/components/student/Tag";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterEvidence } from "@/lib/student/evidence";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "Subject" };

/** S-07: units and chapters of one subject, each with its evidence. */
export default async function SubjectPage({ params }: PageProps<"/learn/[context]/[subject]">) {
  const { context: slug, subject: code } = await params;
  const session = await requireStudent(`/learn/${slug}/${code}`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const o = await loadContextOverview(session.client, ctx);
  const subject = o.syllabus.ok
    ? o.syllabus.value.subjects.find((s) => s.code === code)
    : undefined;
  if (!subject) notFound();
  const stats = new Map((o.report?.chapters ?? []).map((c) => [c.code, c]));

  return (
    <div className="flex flex-col gap-8">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link href={`/learn/${ctx.slug}`} className="hover:text-ink hover:underline">
          Learn
        </Link>{" "}
        / <span className="text-ink">{subject.name}</span>
      </nav>
      <PageHeader
        eyebrow={ctx.label}
        title={subject.name}
        description={`${subject.chapterCount} chapters in ${subject.units.length} units.`}
        actions={
          o.syllabus.ok && o.syllabus.value.versionStatus === "draft" ? (
            <Tag tone="warning">Draft syllabus</Tag>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        {subject.units.map((u) => (
          <section key={u.code} aria-labelledby={`u-${u.code}`} className="flex flex-col gap-3">
            <h2
              id={`u-${u.code}`}
              className="text-sm font-semibold tracking-wide text-ink-muted uppercase"
            >
              {u.name}
            </h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {u.chapters.map((c) => {
                const s = stats.get(c.code);
                return (
                  <li key={c.code}>
                    <Link
                      href={c.href}
                      className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-medium text-ink">{c.name}</span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {c.topics.length} topics
                        </span>
                      </span>
                      <EvidenceMeter
                        compact
                        evidence={chapterEvidence(
                          s ? { items: s.items, sessions: s.sessions, correct: s.correct } : null,
                        )}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <p className="flex items-center gap-2 text-xs text-ink-muted">
        <SubjectMark code={subject.code} name={subject.name} /> Evidence counts first attempts only.
      </p>
    </div>
  );
}
