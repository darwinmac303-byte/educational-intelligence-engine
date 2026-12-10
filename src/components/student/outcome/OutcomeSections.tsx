import { formatDuration, percent, plural } from "@/lib/student/format";
import type { AttemptView } from "@/server/exams";
import { SubjectMark } from "../SubjectMark";
import { Tag } from "../Tag";
import { officialMarking, outcomeOf, subjectRows, totalTimeMs, type ChapterRow } from "./outcome";

export function ScoreSummary({ attempt }: { attempt: AttemptView }) {
  const r = attempt.result;
  if (!r) return null;
  const attempted = r.correct + r.incorrect;
  const accuracy = percent(r.correct, attempted);
  const official = officialMarking(attempt);
  return (
    <section
      aria-labelledby="result-heading"
      className="grid gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
    >
      <div className="flex flex-col gap-2">
        <h2 id="result-heading" className="text-sm font-semibold text-ink-muted">
          Result
        </h2>
        <p className="tabular font-serif text-5xl font-semibold tracking-tight text-ink">
          {r.score} / {r.maxScore}
        </p>
        <div className="flex flex-wrap gap-2">
          <Tag tone={official ? "neutral" : "warning"}>
            {official ? "Exam marking scheme" : "Unofficial practice marking"}
          </Tag>
          {attempt.status === "expired" ? (
            <Tag tone="warning">Submitted after the time limit</Tag>
          ) : null}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Correct", value: String(r.correct) },
          { label: "Wrong", value: String(r.incorrect) },
          { label: "Unanswered", value: String(r.unanswered) },
          {
            label: "Accuracy",
            value: accuracy === null ? "–" : `${accuracy}%`,
            hint:
              accuracy === null
                ? "Nothing answered"
                : `of ${plural(attempted, "answered question")}`,
          },
        ].map((s) => (
          <div
            key={s.label}
            className="flex flex-col gap-0.5 rounded-xl bg-surface-muted px-3 py-2.5"
          >
            <dt className="text-xs font-medium text-ink-muted">{s.label}</dt>
            <dd className="tabular text-xl font-semibold text-ink">{s.value}</dd>
            {s.hint ? <dd className="text-[11px] text-ink-muted">{s.hint}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SubjectTable({ attempt }: { attempt: AttemptView }) {
  const rows = subjectRows(attempt);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="subjects-heading" className="flex flex-col gap-3">
      <h2 id="subjects-heading" className="text-base font-semibold text-ink">
        By subject
      </h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Subject
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                Score
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                Correct
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                Questions
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-2.5 font-normal">
                  <SubjectMark code={r.code} name={r.name} />
                </th>
                <td className="tabular px-4 py-2.5 text-right text-ink">
                  {r.score} / {r.max}
                </td>
                <td className="tabular px-4 py-2.5 text-right text-ink">{r.correct}</td>
                <td className="tabular px-4 py-2.5 text-right text-ink">{r.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const OUTCOME_TEXT = { correct: "Correct", incorrect: "Wrong", unanswered: "Unanswered" } as const;
const OUTCOME_BAR = {
  correct: "bg-success",
  incorrect: "bg-danger",
  unanswered: "bg-line-strong",
} as const;

/** Time per question as a bar list (the table is the data; bars are a visual aid). */
export function TimeList({ attempt }: { attempt: AttemptView }) {
  const total = totalTimeMs(attempt);
  if (total === 0) return null;
  const max = Math.max(...attempt.questions.map((q) => q.response?.timeSpentMs ?? 0), 1);
  return (
    <section aria-labelledby="time-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="time-heading" className="text-base font-semibold text-ink">
          Time per question
        </h2>
        <p className="text-sm text-ink-muted">Total {formatDuration(total)} on questions</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Question
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Outcome
              </th>
              <th scope="col" className="w-1/2 px-4 py-2.5 font-semibold">
                Time
              </th>
            </tr>
          </thead>
          <tbody>
            {attempt.questions.map((q) => {
              const o = outcomeOf(q);
              const t = q.response?.timeSpentMs ?? 0;
              return (
                <tr key={q.id} className="border-b border-line last:border-0">
                  <th scope="row" className="px-4 py-2 font-normal">
                    <a
                      href={`/attempts/${attempt.id}/review#q-${q.position}`}
                      className="font-medium text-brand underline-offset-2 hover:underline"
                    >
                      Q{q.position}
                    </a>
                    {q.subject ? (
                      <span className="ml-2 text-xs text-ink-muted">{q.subject.name}</span>
                    ) : null}
                  </th>
                  <td className="px-4 py-2 text-ink">{OUTCOME_TEXT[o]}</td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true" className="h-2 flex-1 rounded-full bg-surface-muted">
                        <span
                          className={`block h-2 rounded-full ${OUTCOME_BAR[o]}`}
                          style={{ width: `${Math.max(2, (t / max) * 100)}%` }}
                        />
                      </span>
                      <span className="tabular w-20 text-right text-ink">{formatDuration(t)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ChapterRows({ rows, failed }: { rows: readonly ChapterRow[]; failed: boolean }) {
  return (
    <section aria-labelledby="chapters-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="chapters-heading" className="text-base font-semibold text-ink">
          Chapters in this attempt
        </h2>
        <Tag>This attempt only</Tag>
      </div>
      <p className="text-sm text-ink-muted">
        One attempt is not enough to judge a chapter. Chapter analysis needs 15 answers over 3
        sessions; see Progress for the full picture.
      </p>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          Could not load the chapter rows.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-ink-muted">No chapter data for this attempt.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {rows.map((r) => (
            <li
              key={r.code}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <span className="font-medium text-ink">{r.name}</span>
              <span className="tabular text-ink-muted">
                {[
                  r.answered > 0 ? `${r.correct} of ${r.answered} answered right` : null,
                  r.unanswered > 0 ? `${r.unanswered} unanswered` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
