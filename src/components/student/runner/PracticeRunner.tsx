"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { nextClientSeq } from "@/lib/student/answer-queue";
import { EXPLANATION_LABEL, questionLabel } from "@/lib/student/content-label";
import { keyText, markingText, signed } from "@/lib/student/format";
import { SHORTCUT_HELP, shortcutFor } from "@/lib/student/shortcuts";
import type { AttemptView } from "@/server/exams";
import { Tag } from "../Tag";
import { useStorageItem } from "../useStorageItem";
import { Dialog } from "./Dialog";
import { QuestionTools } from "./QuestionTools";
import { hasAnswer, QuestionView, type Draft } from "./QuestionView";
import { apiTransport, demoTransport, type DemoKeys, type Graded } from "./transport";

const draftKey = (attemptId: string) => `eie:draft:${attemptId}`;

/** Unchecked choices kept in this tab, from the raw sessionStorage value. Bad input reads as none. */
function parseDrafts(raw: string | null | undefined): Record<string, Draft> {
  if (!raw) return {};
  try {
    const stored: unknown = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return {};
    const out: Record<string, Draft> = {};
    for (const [id, v] of Object.entries(
      stored as Record<string, { selected?: unknown; text?: unknown }>,
    )) {
      if (!v || typeof v !== "object") continue;
      out[id] = {
        selected: Array.isArray(v.selected)
          ? v.selected.filter((x): x is string => typeof x === "string").slice(0, 8)
          : [],
        text: typeof v.text === "string" ? v.text.slice(0, 100) : "",
      };
    }
    return out;
  } catch {
    return {};
  }
}

function keyLabels(key: unknown): string[] {
  if (!key || typeof key !== "object") return [];
  const c = (key as { correct?: unknown }).correct;
  if (typeof c === "string") return [c];
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [];
}

function isTypingTarget(target: EventTarget | null, key: string): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") {
    const type = (el as HTMLInputElement).type;
    if (!["radio", "checkbox"].includes(type)) return key !== "Enter";
    if (key.startsWith("Arrow")) return true;
  }
  return (el.tagName === "BUTTON" || el.tagName === "A") && (key === "Enter" || key === " ");
}

/**
 * The practice runner (S-13): one question at a time, check, then feedback
 * with the stored key, the explanation's review status and the item's
 * label. Unchecked choices are kept in this tab (sessionStorage) across
 * reloads; a failed check can be retried.
 */
export function PracticeRunner({
  attempt,
  demo,
}: {
  attempt: AttemptView;
  demo?: { readonly keys: DemoKeys; readonly resultHref: string; readonly exitHref: string };
}) {
  const router = useRouter();
  const open = attempt.status === "in_progress";
  const questions = attempt.questions;
  const transport = useMemo(
    () => (demo ? demoTransport("practice", demo.keys) : apiTransport(attempt.id)),
    [demo, attempt.id],
  );
  const summaryHref = demo?.resultHref ?? `/attempts/${attempt.id}/summary`;

  const initialFeedback = useMemo(() => {
    const map: Record<string, Graded> = {};
    for (const q of questions)
      if (q.response && q.response.isCorrect !== null && q.review)
        map[q.id] = {
          isCorrect: q.response.isCorrect,
          score: q.response.score ?? 0,
          key: q.review.key,
          explanation: q.review.explanation,
        };
    return map;
  }, [questions]);

  const [feedback, setFeedback] = useState<Record<string, Graded>>(initialFeedback);
  const [index, setIndex] = useState(() => {
    const first = questions.findIndex((q) => !initialFeedback[q.id]);
    return first < 0 ? 0 : first;
  });
  // Choices made in this view; they override choices restored from this tab.
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const storedRaw = useStorageItem("session", draftKey(attempt.id));
  const drafts = useMemo(() => {
    const stored = parseDrafts(storedRaw);
    return Object.fromEntries(
      questions.map((q) => {
        const restored = initialFeedback[q.id] || q.response?.locked ? undefined : stored[q.id];
        return [
          q.id,
          edits[q.id] ??
            restored ?? {
              selected: [...(q.response?.selected ?? [])],
              text: q.response?.text ?? "",
            },
        ];
      }),
    ) as Record<string, Draft>;
  }, [questions, initialFeedback, storedRaw, edits]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const seq = useRef(0);
  const shownAt = useRef(0);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);

  const q = questions[index];
  const fb = q ? feedback[q.id] : undefined;
  const checked = Object.keys(feedback).length;
  const locked = !open || !!fb || q?.response?.locked === true;

  const change = useCallback(
    (next: Draft) => {
      if (!q) return;
      setEdits((e) => ({ ...e, [q.id]: next }));
      try {
        window.sessionStorage.setItem(
          draftKey(attempt.id),
          JSON.stringify({ ...drafts, [q.id]: next }),
        );
      } catch {
        // Storage blocked: the draft lives in memory only.
      }
    },
    [q, attempt.id, drafts],
  );

  const check = useCallback(async () => {
    if (!q || locked || busy) return;
    const d = drafts[q.id] ?? { selected: [], text: "" };
    if (!hasAnswer(d)) {
      setError({ message: "Choose an option or type an answer first.", retry: false });
      return;
    }
    setBusy(true);
    setError(null);
    seq.current = nextClientSeq(seq.current, Date.now());
    const outcome = await transport.save(q.id, {
      selected: [...d.selected],
      text: d.text,
      markedForReview: false,
      timeSpentMs: Math.min(86_400_000, Date.now() - shownAt.current),
      clientSeq: seq.current,
      answeredAt: new Date().toISOString(),
    });
    setBusy(false);
    if (outcome.kind === "offline") {
      setError({
        message:
          "You appear to be offline. Your choice is kept in this tab; check it again when you are back online.",
        retry: true,
      });
      return;
    }
    if (outcome.kind === "refused") {
      setError({ message: outcome.message, retry: false });
      return;
    }
    if (outcome.kind === "stale" || !outcome.graded) {
      setError({
        message: "Your answer was saved but could not be checked. Reload the page to see it.",
        retry: false,
      });
      return;
    }
    setFeedback((f) => ({ ...f, [q.id]: outcome.graded! }));
    window.setTimeout(() => nextRef.current?.focus(), 0);
  }, [q, locked, busy, drafts, transport]);

  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= questions.length) return;
      setIndex(i);
      setError(null);
    },
    [questions.length],
  );

  const finish = useCallback(async () => {
    setBusy(true);
    const r = await transport.submit();
    setBusy(false);
    if (!r.ok) {
      setError({ message: r.message, retry: r.offline });
      setFinishOpen(false);
      return;
    }
    try {
      window.sessionStorage.removeItem(draftKey(attempt.id));
    } catch {
      // Nothing to clean up.
    }
    router.push(summaryHref);
    router.refresh();
  }, [transport, attempt.id, router, summaryHref]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!q || finishOpen || helpOpen) return;
      if (e.key === "?") {
        setHelpOpen(true);
        return;
      }
      const action = shortcutFor(e, {
        mode: "practice",
        optionCount: locked ? 0 : q.options.length,
        inTextField: isTypingTarget(e.target, e.key),
      });
      if (!action) return;
      e.preventDefault();
      if (action.kind === "choose") {
        const label = q.options[action.index]?.label;
        if (!label) return;
        const d = drafts[q.id] ?? { selected: [], text: "" };
        change({
          ...d,
          selected:
            q.type === "mcq_multi"
              ? d.selected.includes(label)
                ? d.selected.filter((s) => s !== label)
                : [...d.selected, label].sort()
              : [label],
        });
      } else if (action.kind === "check") {
        if (fb) {
          if (index < questions.length - 1) go(index + 1);
          else setFinishOpen(true);
        } else void check();
      } else if (action.kind === "next") go(index + 1);
      else if (action.kind === "previous") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    open,
    q,
    fb,
    locked,
    drafts,
    index,
    questions.length,
    finishOpen,
    helpOpen,
    change,
    check,
    go,
  ]);

  if (!q) return <p className="p-6 text-danger">This practice set has no questions.</p>;
  const draft = drafts[q.id] ?? { selected: [], text: "" };
  const label = questionLabel(q.origin, q.workflowState);
  const last = index === questions.length - 1;

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex min-h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href={demo?.exitHref ?? "/practice"}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <Icon name="chevronLeft" className="h-4 w-4" />
            <span>
              Exit<span className="sr-only"> (your checked answers are saved)</span>
            </span>
          </Link>
          <div className="flex min-w-0 flex-col items-center">
            <h1 className="truncate text-sm font-semibold text-ink">{attempt.title}</h1>
            <p className="tabular text-xs text-ink-muted">
              {checked} of {questions.length} checked
            </p>
          </div>
          <Button variant="secondary" onClick={() => setFinishOpen(true)} disabled={!open || busy}>
            Finish
          </Button>
        </div>
        <ol aria-label="Progress" className="mx-auto flex max-w-3xl gap-1 px-4 pb-2 sm:px-6">
          {questions.map((x, i) => {
            const f = feedback[x.id];
            const state = f
              ? f.isCorrect
                ? "correct"
                : "not correct"
              : i === index
                ? "current"
                : "not checked";
            return (
              <li key={x.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Question ${x.position}: ${state}`}
                  aria-current={i === index ? "step" : undefined}
                  className="flex h-6 w-full items-center"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-full rounded-full ${
                      f
                        ? f.isCorrect
                          ? "bg-success"
                          : "bg-danger"
                        : i === index
                          ? "bg-brand"
                          : "bg-line"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
        <section
          aria-labelledby="question-heading"
          className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="question-heading" className="text-sm font-semibold text-ink">
              Question {q.position} of {questions.length}
              {q.subject ? (
                <span className="font-normal text-ink-muted"> · {q.subject.name}</span>
              ) : null}
            </h2>
            <Tag tone={label.tone} title={label.detail}>
              {label.text}
            </Tag>
          </div>
          <p className="text-xs text-ink-muted">{markingText(q.marking)}</p>
          <QuestionView
            question={q}
            draft={draft}
            disabled={locked || busy}
            onChange={change}
            reviewKey={fb ? keyLabels(fb.key) : undefined}
          />

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-lg border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              <span className="flex-1">{error.message}</span>
              {error.retry ? (
                <Button variant="danger" onClick={() => void check()}>
                  Try again
                </Button>
              ) : null}
            </div>
          ) : null}

          {fb ? (
            <div
              role="status"
              className={`flex flex-col gap-2 rounded-xl border-l-4 p-4 ${fb.isCorrect ? "border-success bg-success-soft" : "border-danger bg-danger-soft"}`}
            >
              <p
                className={`flex items-center gap-2 font-semibold ${fb.isCorrect ? "text-success" : "text-danger"}`}
              >
                <Icon name={fb.isCorrect ? "check" : "x"} className="h-5 w-5" />
                {fb.isCorrect ? "Correct" : "Not correct"} ({signed(fb.score)})
              </p>
              <p className="text-sm text-ink">Answer: {keyText(fb.key) || "see the review"}</p>
              {fb.explanation ? (
                <div className="flex flex-col gap-1 border-t border-line pt-2">
                  <p className="text-xs font-semibold text-ink-muted">{EXPLANATION_LABEL}</p>
                  <p className="text-sm leading-6 text-ink">{fb.explanation}</p>
                </div>
              ) : (
                <p className="text-xs text-ink-muted">No explanation for this question yet.</p>
              )}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {fb || !open ? (
              last ? (
                <Button ref={nextRef} onClick={() => setFinishOpen(true)} disabled={!open}>
                  Finish set
                </Button>
              ) : (
                <Button ref={nextRef} onClick={() => go(index + 1)}>
                  Next question <Icon name="chevronRight" className="h-4 w-4" />
                </Button>
              )
            ) : (
              <>
                <Button onClick={() => void check()} disabled={busy} aria-keyshortcuts="Enter">
                  {busy ? "Checking…" : "Check answer"}
                </Button>
                {!last ? (
                  <Button variant="ghost" onClick={() => go(index + 1)}>
                    Skip for now
                  </Button>
                ) : null}
              </>
            )}
            <span className="flex-1" />
            {index > 0 ? (
              <Button variant="secondary" onClick={() => go(index - 1)}>
                <Icon name="chevronLeft" className="h-4 w-4" /> Previous
              </Button>
            ) : null}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <QuestionTools
            attemptId={attempt.id}
            attemptQuestionId={q.id}
            position={q.position}
            title={attempt.title}
            excerpt={q.stem}
            trackCode={attempt.trackCode}
            chapterCode={attempt.scope.chapter}
          />
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
          >
            <Icon name="keyboard" className="h-4 w-4" /> Shortcuts
          </button>
        </div>
      </div>

      <Dialog
        open={finishOpen}
        title="Finish this practice set?"
        onClose={() => setFinishOpen(false)}
        labelledBy="finish-title"
      >
        <p className="text-sm text-ink">
          You checked {checked} of {questions.length} questions.
          {checked < questions.length ? " Questions you did not check count as unanswered." : ""}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setFinishOpen(false)} disabled={busy}>
            Keep practising
          </Button>
          <Button onClick={() => void finish()} disabled={busy}>
            {busy ? "Finishing…" : "Finish set"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={helpOpen}
        title="Keyboard shortcuts"
        onClose={() => setHelpOpen(false)}
        labelledBy="practice-help-title"
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {SHORTCUT_HELP.filter((h) => !h.exam).map((h) => (
            <div key={h.keys} className="contents">
              <dt>
                <kbd className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-xs">
                  {h.keys}
                </kbd>
              </dt>
              <dd className="text-ink">{h.action}</dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setHelpOpen(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
