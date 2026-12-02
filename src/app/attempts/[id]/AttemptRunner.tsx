"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import type { AttemptQuestionView, AttemptView } from "@/server/exams";

type Draft = { selected: string[]; text: string; marked: boolean };
type Feedback = { isCorrect: boolean; score: number; key: unknown; explanation: string | null };

function keyText(key: unknown): string {
  if (!key || typeof key !== "object") return "";
  const k = key as { type?: string; correct?: string | string[]; value?: number; unit?: string };
  if (k.type === "mcq_single") return `Option ${String(k.correct)}`;
  if (k.type === "mcq_multi" && Array.isArray(k.correct)) return `Options ${k.correct.join(", ")}`;
  if (typeof k.value === "number") return `${k.value}${k.unit ? ` ${k.unit}` : ""}`;
  return "";
}

function markingText(q: AttemptQuestionView): string {
  const m = q.marking;
  const sign = (n: number) => (n > 0 ? `+${n}` : String(n));
  return `${sign(m.correct)} correct, ${sign(m.incorrect)} wrong, ${sign(m.unanswered)} unanswered${
    m.official ? "" : " (unofficial practice marking)"
  }`;
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function AttemptRunner({ attempt }: { attempt: AttemptView }) {
  const router = useRouter();
  const open = attempt.status === "in_progress";
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      attempt.questions.map((q) => [
        q.id,
        {
          selected: [...(q.response?.selected ?? [])],
          text: q.response?.text ?? "",
          marked: q.response?.status === "marked" || q.response?.status === "answered_marked",
        },
      ]),
    ),
  );
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const seq = useRef(0);
  const shownAt = useRef(0);
  const offset = useRef(0);
  const [remaining, setRemaining] = useState<number | null>(null);

  // Clock skew between this device and the server, and the per-question timer.
  useEffect(() => {
    offset.current = new Date(attempt.serverNow).getTime() - Date.now();
    // Tenths of a second since 2026: grows across reloads so the server keeps the latest save.
    seq.current = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 100);
  }, [attempt.serverNow]);
  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);

  const q = attempt.questions[index];

  const submit = useCallback(async () => {
    setBusy(true);
    const res = await fetch(`/api/v1/attempts/${attempt.id}/submit`, { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      setError("Could not submit. Please try again.");
      return;
    }
    router.refresh();
  }, [attempt.id, router]);

  useEffect(() => {
    if (!open || !attempt.deadlineAt) return;
    const deadline = new Date(attempt.deadlineAt).getTime();
    const t = setInterval(() => {
      const left = deadline - (Date.now() + offset.current);
      setRemaining(left);
      if (left <= 0) {
        clearInterval(t);
        void submit();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [open, attempt.deadlineAt, submit]);

  if (!q) return <Notice tone="error">This attempt has no questions.</Notice>;
  const draft = drafts[q.id] ?? { selected: [], text: "", marked: false };
  const fb =
    feedback[q.id] ??
    (q.review && q.response?.isCorrect !== null && q.response
      ? {
          isCorrect: q.response.isCorrect ?? false,
          score: q.response.score ?? 0,
          key: q.review.key,
          explanation: q.review.explanation,
        }
      : undefined);
  const locked = !open || q.response?.locked === true || feedback[q.id] !== undefined;
  const choice = q.type === "mcq_single" || q.type === "mcq_multi" || q.type === "assertion_reason";

  function update(next: Partial<Draft>) {
    setDrafts((d) => ({ ...d, [q!.id]: { ...draft, ...next } }));
  }

  async function save(marked = draft.marked): Promise<boolean> {
    if (!q) return false;
    setBusy(true);
    setError(null);
    seq.current += 1;
    const res = await fetch(`/api/v1/attempt-questions/${q.id}/response`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        selected: draft.selected,
        text: draft.text,
        markedForReview: marked,
        timeSpentMs: Math.min(86_400_000, Date.now() - shownAt.current),
        clientSeq: seq.current,
        answeredAt: new Date().toISOString(),
      }),
    });
    setBusy(false);
    const body = (await res.json().catch(() => null)) as {
      data?: { graded?: boolean } & Partial<Feedback>;
      error?: { message: string };
    } | null;
    if (!res.ok) {
      setError(body?.error?.message ?? "Could not save your answer.");
      return false;
    }
    if (body?.data?.graded) {
      const d = body.data;
      setFeedback((f) => ({
        ...f,
        [q.id]: {
          isCorrect: !!d.isCorrect,
          score: d.score ?? 0,
          key: d.key,
          explanation: d.explanation ?? null,
        },
      }));
    }
    return true;
  }

  function go(i: number) {
    setIndex(i);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{attempt.title}</h1>
        {remaining !== null && open ? (
          <p role="timer" aria-live="off" className="font-mono text-lg">
            {formatClock(remaining)}
          </p>
        ) : null}
      </div>

      {attempt.result ? (
        <section aria-labelledby="result" className="rounded-md border border-line bg-surface p-4">
          <h2 id="result" className="text-lg font-semibold">
            Result
          </h2>
          <p className="text-2xl font-bold">
            {attempt.result.score} / {attempt.result.maxScore}
          </p>
          <p className="text-ink-muted">
            {attempt.result.correct} correct · {attempt.result.incorrect} wrong ·{" "}
            {attempt.result.unanswered} unanswered
            {attempt.status === "expired" ? " · submitted after the time limit" : ""}
          </p>
        </section>
      ) : null}

      <nav aria-label="Questions" className="flex flex-wrap gap-2">
        {attempt.questions.map((x, i) => {
          const d = drafts[x.id];
          const answered = (d?.selected.length ?? 0) > 0 || (d?.text ?? "") !== "";
          return (
            <button
              key={x.id}
              type="button"
              onClick={() => go(i)}
              aria-current={i === index ? "step" : undefined}
              aria-label={`Question ${x.position}${answered ? ", answered" : ""}${d?.marked ? ", marked for review" : ""}`}
              className={`min-h-11 min-w-11 rounded-md border px-2 text-sm font-semibold ${
                i === index
                  ? "border-brand bg-brand text-white"
                  : answered
                    ? "border-line bg-surface-muted"
                    : "border-line bg-surface"
              } ${d?.marked ? "ring-2 ring-warning" : ""}`}
            >
              {x.position}
            </button>
          );
        })}
      </nav>

      <section
        aria-labelledby="qhead"
        className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4"
      >
        <h2 id="qhead" className="text-sm font-semibold text-ink-muted">
          Question {q.position} of {attempt.questions.length} · {markingText(q)}
        </h2>
        <p className="whitespace-pre-wrap text-base">{q.stem}</p>

        {choice ? (
          <fieldset className="flex flex-col gap-2" disabled={locked}>
            <legend className="sr-only">Options</legend>
            {q.options.map((o) => (
              <label
                key={o.label}
                className="flex min-h-11 items-center gap-3 rounded-md border border-line px-3"
              >
                <input
                  type={q.type === "mcq_multi" ? "checkbox" : "radio"}
                  name={`q-${q.id}`}
                  value={o.label}
                  checked={draft.selected.includes(o.label)}
                  onChange={(e) =>
                    update({
                      selected:
                        q.type === "mcq_multi"
                          ? e.target.checked
                            ? [...draft.selected, o.label]
                            : draft.selected.filter((s) => s !== o.label)
                          : [o.label],
                    })
                  }
                />
                <span className="font-semibold">{o.label}.</span> <span>{o.body}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor={`ans-${q.id}`} className="text-sm font-medium">
              Your answer{q.answerUnit ? ` (in ${q.answerUnit}, or give another unit)` : ""}
            </label>
            <input
              id={`ans-${q.id}`}
              inputMode={q.answerUnit ? "text" : "decimal"}
              disabled={locked}
              value={draft.text}
              onChange={(e) => update({ text: e.target.value })}
              className="min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base"
            />
          </div>
        )}

        {error ? <Notice tone="error">{error}</Notice> : null}

        {fb ? (
          <div
            role="status"
            className={`rounded-md p-3 ${fb.isCorrect ? "bg-surface-muted" : "bg-surface-muted"}`}
          >
            <p className="font-semibold">
              {fb.isCorrect ? "Correct" : "Not correct"} ({fb.score > 0 ? `+${fb.score}` : fb.score}
              )
            </p>
            <p>Answer: {keyText(fb.key)}</p>
            {fb.explanation ? <p className="mt-1 text-ink-muted">{fb.explanation}</p> : null}
          </div>
        ) : !open && q.review ? (
          <div className="rounded-md bg-surface-muted p-3">
            <p className="font-semibold">Not answered</p>
            <p>Answer: {keyText(q.review.key)}</p>
            {q.review.explanation ? (
              <p className="mt-1 text-ink-muted">{q.review.explanation}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {open && !locked && attempt.mode === "practice" ? (
            <Button disabled={busy} onClick={() => void save()}>
              Check answer
            </Button>
          ) : null}
          {open && attempt.mode === "exam" ? (
            <>
              <Button
                disabled={busy}
                onClick={() =>
                  void save().then(
                    (okSave) => okSave && index < attempt.questions.length - 1 && go(index + 1),
                  )
                }
              >
                Save and next
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  update({ marked: !draft.marked });
                  void save(!draft.marked);
                }}
              >
                {draft.marked ? "Unmark review" : "Mark for review"}
              </Button>
            </>
          ) : null}
          {index > 0 ? (
            <Button variant="secondary" onClick={() => go(index - 1)}>
              Previous
            </Button>
          ) : null}
          {index < attempt.questions.length - 1 ? (
            <Button variant="secondary" onClick={() => go(index + 1)}>
              Next
            </Button>
          ) : null}
        </div>
      </section>

      {open ? (
        confirmSubmit ? (
          <div className="flex flex-wrap items-center gap-2">
            <p>Submit now? You cannot change answers afterwards.</p>
            <Button disabled={busy} onClick={() => void submit()}>
              Yes, submit
            </Button>
            <Button variant="secondary" onClick={() => setConfirmSubmit(false)}>
              Keep working
            </Button>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setConfirmSubmit(true)}>
            Finish and submit
          </Button>
        )
      ) : (
        <Link href="/practice" className="underline">
          Back to practice
        </Link>
      )}
    </div>
  );
}
