import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EvidenceMeter } from "@/components/student/EvidenceMeter";
import { ScoreSummary } from "@/components/student/outcome/OutcomeSections";
import { chapterRows } from "@/components/student/outcome/outcome";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterEvidence } from "@/lib/student/evidence";
import { formatDateTime } from "@/lib/student/format";
import { getTrackActivity } from "@/server/analytics";
import { getAttempt } from "@/server/exams";
import { requireStudent } from "@/server/student/context";
import { attemptTitle } from "@/server/student/titles";

export const metadata: Metadata = { title: "Practice summary" };

/** S-14: after a practice set — what happened, and the evidence it added per chapter. */
export default async function SummaryPage({ params }: PageProps<"/attempts/[id]/summary">) {
  const { id } = await params;
  const session = await requireStudent(`/attempts/${id}/summary`);
  const attempt = await getAttempt(session.client, id);
  if (!attempt.ok) notFound();
  const a = attempt.value;
  if (a.status === "in_progress") redirect(`/attempts/${a.id}`);
  if (a.mode === "exam") redirect(`/attempts/${a.id}/result`);
  const activity = await getTrackActivity(session.client, a.trackCode);
  const rows = activity.ok ? chapterRows(activity.value.events, a.id) : [];
  const stats = new Map(activity.ok ? activity.value.report.chapters.map((c) => [c.code, c]) : []);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Practice summary"
        title={await attemptTitle(session.client, a)}
        description={a.submittedAt ? `Finished ${formatDateTime(a.submittedAt)}` : undefined}
        actions={
          <>
            <LinkButton href={`/attempts/${a.id}/review`}>Review answers</LinkButton>
            <LinkButton href="/practice" variant="secondary">
              Practise again
            </LinkButton>
          </>
        }
      />
      <ScoreSummary attempt={a} />
      <section aria-labelledby="evidence-heading" className="flex flex-col gap-3">
        <h2 id="evidence-heading" className="text-base font-semibold text-ink">
          Evidence added
        </h2>
        <p className="text-sm text-ink-muted">
          Each chapter needs 15 answers over 3 sessions before EIE analyses it. These meters count
          all your practice in this exam, not just this set.
        </p>
        {!activity.ok ? (
          <p role="alert" className="text-sm text-danger">
            Could not load your chapter evidence.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No checked answers in this set, so no evidence was added.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {rows.map((r) => {
              const s = stats.get(r.code);
              return (
                <li
                  key={r.code}
                  className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium text-ink">{r.name}</p>
                    <p className="tabular text-xs text-ink-muted">
                      This set: {r.correct} of {r.answered} right
                    </p>
                  </div>
                  <EvidenceMeter
                    evidence={chapterEvidence(
                      s ? { items: s.items, sessions: s.sessions, correct: s.correct } : null,
                    )}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
