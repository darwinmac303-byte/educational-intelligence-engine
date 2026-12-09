import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  ChapterRows,
  ScoreSummary,
  SubjectTable,
  TimeList,
} from "@/components/student/outcome/OutcomeSections";
import { chapterRows } from "@/components/student/outcome/outcome";
import { Tag } from "@/components/student/Tag";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { PRACTICE_FORMAT_DETAIL, PRACTICE_FORMAT_LABEL } from "@/lib/student/content-label";
import { formatDateTime } from "@/lib/student/format";
import { getTrackActivity } from "@/server/analytics";
import { getAttempt } from "@/server/exams";
import { requireStudent } from "@/server/student/context";
import { attemptTitle } from "@/server/student/titles";

export const metadata: Metadata = { title: "Test result" };

/** S-19: the result of a timed test. No rank, percentile or predicted score. */
export default async function ResultPage({ params }: PageProps<"/attempts/[id]/result">) {
  const { id } = await params;
  const session = await requireStudent(`/attempts/${id}/result`);
  const attempt = await getAttempt(session.client, id);
  if (!attempt.ok) notFound();
  const a = attempt.value;
  if (a.status === "in_progress") redirect(`/attempts/${a.id}`);
  if (a.mode !== "exam") redirect(`/attempts/${a.id}/summary`);
  const activity = await getTrackActivity(session.client, a.trackCode);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Test result"
        title={await attemptTitle(session.client, a)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {a.submittedAt ? <span>Submitted {formatDateTime(a.submittedAt)}</span> : null}
            <Tag tone="accent" title={PRACTICE_FORMAT_DETAIL}>
              {PRACTICE_FORMAT_LABEL}
            </Tag>
          </span>
        }
        actions={
          <>
            <LinkButton href={`/attempts/${a.id}/review`}>Review answers</LinkButton>
            <LinkButton href="/tests" variant="secondary">
              Tests
            </LinkButton>
          </>
        }
      />
      <ScoreSummary attempt={a} />
      <SubjectTable attempt={a} />
      <TimeList attempt={a} />
      <ChapterRows
        rows={activity.ok ? chapterRows(activity.value.events, a.id) : []}
        failed={!activity.ok}
      />
      <p className="text-xs text-ink-muted">
        EIE does not show ranks, percentiles or predicted scores: there is no validated basis for
        them yet. Questions are synthetic development items, not official exam questions.
      </p>
    </div>
  );
}
