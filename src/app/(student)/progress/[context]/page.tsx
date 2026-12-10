import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisPanel } from "@/components/student/analysis/AnalysisPanel";
import { SubjectMark } from "@/components/student/SubjectMark";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterEvidence } from "@/lib/student/evidence";
import { contextFromSlug, requireStudent } from "@/server/student/context";
import { loadContextOverview } from "@/server/student/overview";

export const metadata: Metadata = { title: "Progress" };

/** S-21: progress in one study context. Real counts only; no rank, percentile or prediction. */
export default async function ProgressPage({ params }: PageProps<"/progress/[context]">) {
  const { context: slug } = await params;
  const session = await requireStudent(`/progress/${slug}`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  const o = await loadContextOverview(session.client, ctx);
  const stats = new Map((o.report?.chapters ?? []).map((c) => [c.code, c]));
  const subjects = o.syllabus.ok ? o.syllabus.value.subjects : [];
  const states = { none: 0, building: 0, enough: 0 };
  const perSubject = subjects.map((s) => {
    const counts = { none: 0, building: 0, enough: 0 };
    for (const c of s.units.flatMap((u) => u.chapters)) {
      const st = stats.get(c.code);
      const e = chapterEvidence(
        st ? { items: st.items, sessions: st.sessions, correct: st.correct } : null,
      );
      counts[e.state] += 1;
      states[e.state] += 1;
    }
    return { ...s, counts };
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Progress · ${ctx.label}`}
        title="Your progress"
        description="What you have answered, and how much evidence each chapter has. EIE shows no ranks, percentiles or predicted scores."
      />
      {o.activityFailed ? <Notice tone="error">Could not load your analysis.</Notice> : null}

      <section aria-labelledby="evidence-overview" className="flex flex-col gap-3">
        <h2 id="evidence-overview" className="text-base font-semibold text-ink">
          Chapter evidence
        </h2>
        <dl className="grid grid-cols-3 gap-3">
          {[
            { label: "Enough evidence", value: states.enough },
            { label: "Building evidence", value: states.building },
            { label: "Not started", value: states.none },
          ].map((s) => (
            <div
              key={s.label}
              className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4"
            >
              <dt className="text-xs font-medium text-ink-muted">{s.label}</dt>
              <dd className="tabular text-2xl font-semibold text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink-muted">
          A chapter has enough evidence at 15 first-attempt answers over 3 sessions.
        </p>
      </section>

      {perSubject.length > 0 ? (
        <section aria-labelledby="by-subject" className="flex flex-col gap-3">
          <h2 id="by-subject" className="text-base font-semibold text-ink">
            By subject
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {perSubject.map((s) => {
              const total = s.chapterCount || 1;
              return (
                <li key={s.code}>
                  <Link
                    href={`/progress/${ctx.slug}/${s.code}`}
                    className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
                  >
                    <SubjectMark code={s.code} name={s.name} />
                    <span
                      aria-hidden="true"
                      className="flex h-2 overflow-hidden rounded-full bg-surface-muted"
                    >
                      <span
                        className="bg-brand"
                        style={{ width: `${(s.counts.enough / total) * 100}%` }}
                      />
                      <span
                        className="bg-accent"
                        style={{ width: `${(s.counts.building / total) * 100}%` }}
                      />
                    </span>
                    <span className="tabular text-sm text-ink-muted">
                      {s.counts.enough} enough · {s.counts.building} building · {s.counts.none} not
                      started
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {o.report ? <AnalysisPanel report={o.report} /> : null}
    </div>
  );
}
