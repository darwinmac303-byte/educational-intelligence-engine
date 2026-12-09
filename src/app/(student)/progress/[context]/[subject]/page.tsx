import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EvidenceMeter } from "@/components/student/EvidenceMeter";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterEvidence } from "@/lib/student/evidence";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "Subject progress" };

/** S-22: every chapter of one subject with its evidence (table first; meters are a visual aid). */
export default async function SubjectProgressPage({
  params,
}: PageProps<"/progress/[context]/[subject]">) {
  const { context: slug, subject: code } = await params;
  const session = await requireStudent(`/progress/${slug}/${code}`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const o = await loadContextOverview(session.client, ctx);
  const subject = o.syllabus.ok
    ? o.syllabus.value.subjects.find((s) => s.code === code)
    : undefined;
  if (!subject) notFound();
  const stats = new Map((o.report?.chapters ?? []).map((c) => [c.code, c]));

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link href={`/progress/${ctx.slug}`} className="hover:text-ink hover:underline">
          Progress
        </Link>{" "}
        / <span className="text-ink">{subject.name}</span>
      </nav>
      <PageHeader
        eyebrow={ctx.label}
        title={`${subject.name} progress`}
        description="First-attempt answers per chapter. Repeats do not add evidence."
      />
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Chapter
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                Answers
              </th>
              <th scope="col" className="hidden px-4 py-2.5 text-right font-semibold sm:table-cell">
                Right
              </th>
              <th scope="col" className="hidden px-4 py-2.5 text-right font-semibold sm:table-cell">
                Sessions
              </th>
              <th scope="col" className="w-40 px-4 py-2.5 font-semibold sm:w-64">
                Evidence
              </th>
            </tr>
          </thead>
          <tbody>
            {subject.units
              .flatMap((u) => u.chapters)
              .map((c) => {
                const s = stats.get(c.code);
                return (
                  <tr key={c.code} className="border-b border-line last:border-0">
                    <th scope="row" className="px-4 py-3 font-normal">
                      <Link
                        href={c.href}
                        className="font-medium text-ink hover:text-brand hover:underline"
                      >
                        {c.name}
                      </Link>
                    </th>
                    <td className="tabular px-4 py-3 text-right text-ink">{s?.items ?? 0}</td>
                    <td className="tabular hidden px-4 py-3 text-right text-ink sm:table-cell">
                      {s?.correct ?? 0}
                    </td>
                    <td className="tabular hidden px-4 py-3 text-right text-ink sm:table-cell">
                      {s?.sessions ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <EvidenceMeter
                        compact
                        evidence={chapterEvidence(
                          s ? { items: s.items, sessions: s.sessions, correct: s.correct } : null,
                        )}
                      />
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
