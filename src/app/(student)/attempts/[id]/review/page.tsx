import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { outcomeOf, type QuestionOutcome } from "@/components/student/outcome/outcome";
import { QuestionTools } from "@/components/student/runner/QuestionTools";
import { Tag } from "@/components/student/Tag";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { EXPLANATION_LABEL, questionLabel } from "@/lib/student/content-label";
import { formatDuration, keyText, responseText, signed } from "@/lib/student/format";
import { stateFromStatus } from "@/lib/student/palette";
import { getAttempt } from "@/server/exams";
import { requireStudent } from "@/server/student/context";
import { attemptTitle } from "@/server/student/titles";

export const metadata: Metadata = { title: "Review answers" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "incorrect", label: "Wrong" },
  { key: "unanswered", label: "Unanswered" },
  { key: "marked", label: "Marked" },
  { key: "correct", label: "Correct" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

const OUTCOME: Record<QuestionOutcome, { text: string; tone: "success" | "danger" | "neutral" }> = {
  correct: { text: "Correct", tone: "success" },
  incorrect: { text: "Wrong", tone: "danger" },
  unanswered: { text: "Unanswered", tone: "neutral" },
};

function keyLabels(key: unknown): string[] {
  if (!key || typeof key !== "object") return [];
  const c = (key as { correct?: unknown }).correct;
  if (typeof c === "string") return [c];
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [];
}

/** S-20: every question with the student's answer, the stored key and the explanation's status. */
export default async function ReviewPage({
  params,
  searchParams,
}: PageProps<"/attempts/[id]/review">) {
  const { id } = await params;
  const session = await requireStudent(`/attempts/${id}/review`);
  const attempt = await getAttempt(session.client, id);
  if (!attempt.ok) notFound();
  const a = attempt.value;
  if (a.status === "in_progress") redirect(`/attempts/${a.id}`);
  const show = (await searchParams).show;
  const filter: Filter = FILTERS.some((f) => f.key === show) ? (show as Filter) : "all";

  const rows = a.questions.map((q) => {
    const state = stateFromStatus(q.response?.status);
    return { q, outcome: outcomeOf(q), marked: state === "marked" || state === "answered_marked" };
  });
  const count = (f: Filter) =>
    f === "all"
      ? rows.length
      : f === "marked"
        ? rows.filter((r) => r.marked).length
        : rows.filter((r) => r.outcome === f).length;
  const visible = rows.filter((r) =>
    filter === "all" ? true : filter === "marked" ? r.marked : r.outcome === filter,
  );
  const title = await attemptTitle(session.client, a);
  const back = a.mode === "exam" ? `/attempts/${a.id}/result` : `/attempts/${a.id}/summary`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Review answers"
        title={title}
        description="Your answer, the stored answer key and the explanation for each question. Explanations have not been reviewed by subject experts yet."
        actions={
          <LinkButton href={back} variant="secondary">
            {a.mode === "exam" ? "Back to result" : "Back to summary"}
          </LinkButton>
        }
      />
      <nav aria-label="Filter questions" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={
              f.key === "all"
                ? `/attempts/${a.id}/review`
                : `/attempts/${a.id}/review?show=${f.key}`
            }
            aria-current={filter === f.key ? "page" : undefined}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${
              filter === f.key
                ? "bg-ink text-canvas"
                : "border border-line-strong bg-surface text-ink hover:bg-surface-muted"
            }`}
          >
            {f.label} <span className="tabular opacity-80">{count(f.key)}</span>
          </Link>
        ))}
      </nav>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong bg-surface p-6 text-center text-sm text-ink-muted">
          No questions in this group.
        </p>
      ) : (
        <ol className="flex flex-col gap-4">
          {visible.map(({ q, outcome, marked }) => {
            const label = questionLabel(q.origin, q.workflowState);
            const key = q.review?.key;
            const labels = keyLabels(key);
            const mine = responseText(q.response?.selected ?? [], q.response?.text ?? "");
            return (
              <li key={q.id} id={`q-${q.position}`} className="scroll-mt-24">
                <article
                  aria-labelledby={`q-${q.position}-h`}
                  className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id={`q-${q.position}-h`} className="text-sm font-semibold text-ink">
                      Question {q.position}
                      {q.subject ? (
                        <span className="font-normal text-ink-muted"> · {q.subject.name}</span>
                      ) : null}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag tone={OUTCOME[outcome].tone}>
                        {OUTCOME[outcome].text}
                        {q.response?.score !== null && q.response?.score !== undefined
                          ? ` (${signed(q.response.score)})`
                          : ""}
                      </Tag>
                      {marked ? <Tag tone="review">Marked for review</Tag> : null}
                      <Tag tone={label.tone} title={label.detail}>
                        {label.text}
                      </Tag>
                    </div>
                  </div>
                  <p className="font-serif text-[1.0625rem] leading-7 whitespace-pre-wrap text-ink">
                    {q.stem}
                  </p>
                  {q.options.length > 0 ? (
                    <ul className="flex flex-col gap-2">
                      {q.options.map((o) => {
                        const chosen = q.response?.selected.includes(o.label) ?? false;
                        const correct = labels.includes(o.label);
                        return (
                          <li
                            key={o.label}
                            className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border px-3.5 py-2.5 text-sm ${
                              correct
                                ? "border-success bg-success-soft"
                                : chosen
                                  ? "border-danger bg-danger-soft"
                                  : "border-line"
                            }`}
                          >
                            <span className="font-semibold text-ink">{o.label}.</span>
                            <span className="flex-1 text-ink">{o.body}</span>
                            {chosen ? (
                              <span className="text-xs font-semibold text-ink">Your answer</span>
                            ) : null}
                            {correct ? (
                              <span className="text-xs font-semibold text-success">Answer key</span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                  <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                    <dt className="text-ink-muted">Your answer</dt>
                    <dd className="text-ink">{mine || "Not answered"}</dd>
                    <dt className="text-ink-muted">Answer key</dt>
                    <dd className="text-ink">{keyText(key) || "Not available"}</dd>
                    {q.response?.timeSpentMs ? (
                      <>
                        <dt className="text-ink-muted">Time</dt>
                        <dd className="tabular text-ink">
                          {formatDuration(q.response.timeSpentMs)}
                        </dd>
                      </>
                    ) : null}
                  </dl>
                  {q.review?.explanation ? (
                    <div className="flex flex-col gap-1 rounded-xl bg-surface-muted p-4">
                      <p className="text-xs font-semibold text-ink-muted">{EXPLANATION_LABEL}</p>
                      <p className="text-sm leading-6 text-ink">{q.review.explanation}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">No explanation for this question yet.</p>
                  )}
                  <QuestionTools
                    attemptId={a.id}
                    attemptQuestionId={q.id}
                    position={q.position}
                    title={title}
                    excerpt={q.stem}
                    trackCode={a.trackCode}
                    chapterCode={a.scope.chapter}
                  />
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
