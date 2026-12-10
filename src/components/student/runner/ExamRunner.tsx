"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import {
  PRACTICE_FORMAT_DETAIL,
  PRACTICE_FORMAT_LABEL,
  questionLabel,
} from "@/lib/student/content-label";
import { formatClock, markingText } from "@/lib/student/format";
import {
  PALETTE_META,
  answeredCount,
  countStates,
  stateFromDraft,
  stateFromStatus,
  type PaletteState,
} from "@/lib/student/palette";
import { SHORTCUT_HELP, shortcutFor } from "@/lib/student/shortcuts";
import type { AttemptView } from "@/server/exams";
import { Tag } from "../Tag";
import { Dialog } from "./Dialog";
import { PaletteGrid, PaletteLegend } from "./Palette";
import { hasAnswer, QuestionView, type Draft } from "./QuestionView";
import { apiTransport, demoTransport, type DemoKeys } from "./transport";
import { useAnswerSync } from "./useAnswerSync";

const AUTOSAVE_MS = 600;

function isTypingTarget(target: EventTarget | null, key: string): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") {
    const type = (el as HTMLInputElement).type;
    if (!["radio", "checkbox", "button", "submit"].includes(type)) return true;
    // Arrow keys move between radio options natively.
    if (key.startsWith("Arrow")) return true;
  }
  return (el.tagName === "BUTTON" || el.tagName === "A") && (key === "Enter" || key === " ");
}

/**
 * The exam interface (S-17): focus mode, server timer, five-state palette,
 * Save & Next / Mark for review & Next / Clear response / Previous,
 * autosave, offline queue, submit dialog with counts, resume dialog and
 * keyboard shortcuts. It is the EIE practice format, not an official
 * exam pattern.
 */
export function ExamRunner({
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
    () => (demo ? demoTransport("exam", demo.keys) : apiTransport(attempt.id)),
    [demo, attempt.id],
  );
  const sync = useAnswerSync(attempt.id, transport, open);
  const resultHref = demo?.resultHref ?? `/attempts/${attempt.id}/result`;

  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      questions.map((q) => [
        q.id,
        { selected: [...(q.response?.selected ?? [])], text: q.response?.text ?? "" },
      ]),
    ),
  );
  const [marked, setMarked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      questions.map((q) => {
        const s = stateFromStatus(q.response?.status);
        return [q.id, s === "marked" || s === "answered_marked"];
      }),
    ),
  );
  const [visited, setVisited] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(questions.map((q, i) => [q.id, q.response !== null || (open && i === 0)])),
  );
  const [subject, setSubject] = useState<string>("all");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [resumeOpen, setResumeOpen] = useState(
    () => open && questions.some((q) => q.response !== null),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [announcement, setAnnouncement] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);

  const draftsRef = useRef(drafts);
  const markedRef = useRef(marked);
  useLayoutEffect(() => {
    draftsRef.current = drafts;
    markedRef.current = marked;
  });
  // Questions whose first visit the server already knows about.
  const recorded = useRef<Set<string>>(
    new Set(questions.filter((x) => x.response !== null).map((x) => x.id)),
  );
  const times = useRef<Record<string, number>>(
    Object.fromEntries(questions.map((q) => [q.id, q.response?.timeSpentMs ?? 0])),
  );
  const shownAt = useRef(0);
  const offset = useRef(0);
  const debounce = useRef<{ id: string; timer: number } | null>(null);
  const submittingRef = useRef(false);
  const warned = useRef<Set<number>>(new Set());

  const q = questions[index];

  const elapsedFor = useCallback(
    (id: string) => {
      const base = times.current[id] ?? 0;
      return q && q.id === id ? base + (Date.now() - shownAt.current) : base;
    },
    [q],
  );

  const persist = useCallback(
    async (id: string) => {
      const d = draftsRef.current[id] ?? { selected: [], text: "" };
      setSaveState("saving");
      const outcome = await sync.save(id, {
        selected: [...d.selected],
        text: d.text,
        markedForReview: markedRef.current[id] ?? false,
        timeSpentMs: Math.min(86_400_000, Math.round(elapsedFor(id))),
      });
      if (outcome.kind === "refused") {
        setError(outcome.message);
        setSaveState("idle");
      } else {
        setSaveState("saved");
        if (outcome.kind === "saved") setError(null);
      }
    },
    [sync, elapsedFor],
  );

  const flushDebounced = useCallback(async () => {
    const pending = debounce.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    debounce.current = null;
    await persist(pending.id);
  }, [persist]);

  const schedule = useCallback(
    (id: string) => {
      if (debounce.current) window.clearTimeout(debounce.current.timer);
      debounce.current = {
        id,
        timer: window.setTimeout(() => {
          debounce.current = null;
          void persist(id);
        }, AUTOSAVE_MS),
      };
    },
    [persist],
  );

  // Clock skew between this device and the server.
  useEffect(() => {
    offset.current = new Date(attempt.serverNow).getTime() - Date.now();
  }, [attempt.serverNow]);

  // Entering a question: start its clock and record the visit once.
  useEffect(() => {
    if (!q || !open) return;
    shownAt.current = Date.now();
    if (!recorded.current.has(q.id)) {
      recorded.current.add(q.id);
      void persist(q.id);
    }
    const spent = times.current;
    return () => {
      spent[q.id] = (spent[q.id] ?? 0) + (Date.now() - shownAt.current);
    };
    // Only when the question changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q?.id, open]);

  const submit = useCallback(
    async (auto: boolean) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setError(null);
      await flushDebounced();
      const left = await sync.flush();
      if (left > 0 && !auto) {
        setError(
          `${left} ${left === 1 ? "answer is" : "answers are"} saved only on this device. Reconnect to the internet, then submit.`,
        );
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
      const r = await transport.submit();
      if (!r.ok) {
        setError(r.message);
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
      setSubmitOpen(false);
      router.push(resultHref);
      router.refresh();
    },
    [flushDebounced, sync, transport, router, resultHref],
  );

  // Server-anchored timer; auto-submit at the deadline.
  useEffect(() => {
    if (!open || !attempt.deadlineAt) return;
    const deadline = new Date(attempt.deadlineAt).getTime();
    const tick = () => {
      const left = deadline - (Date.now() + offset.current);
      setRemaining(left);
      for (const mark of [5 * 60_000, 60_000]) {
        if (left <= mark && left > 0 && !warned.current.has(mark)) {
          warned.current.add(mark);
          setAnnouncement(mark === 60_000 ? "One minute left." : "Five minutes left.");
        }
      }
      if (left <= 0) {
        window.clearInterval(t);
        setAnnouncement("Time is up. Submitting your test.");
        void submit(true);
      }
    };
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [open, attempt.deadlineAt, submit]);

  const states: PaletteState[] = useMemo(
    () =>
      questions.map((x) =>
        stateFromDraft({
          visited: visited[x.id] ?? false,
          answered: hasAnswer(drafts[x.id]),
          marked: marked[x.id] ?? false,
        }),
      ),
    [questions, visited, drafts, marked],
  );
  const counts = useMemo(() => countStates(states), [states]);
  const subjects = useMemo(() => {
    const seen = new Map<string, { name: string; count: number }>();
    for (const x of questions)
      if (x.subject) {
        const s = seen.get(x.subject.code);
        seen.set(x.subject.code, { name: x.subject.name, count: (s?.count ?? 0) + 1 });
      }
    return [...seen.entries()].map(([code, v]) => ({ code, ...v }));
  }, [questions]);
  const paletteItems = questions
    .map((x, i) => ({
      id: x.id,
      position: x.position,
      state: states[i] ?? "not_visited",
      subjectName: x.subject?.name ?? null,
      subjectCode: x.subject?.code ?? null,
    }))
    .filter((x) => subject === "all" || x.subjectCode === subject);

  const go = useCallback(
    async (i: number) => {
      if (i < 0 || i >= questions.length) return;
      await flushDebounced();
      const target = questions[i];
      if (target) setVisited((v) => (v[target.id] ? v : { ...v, [target.id]: true }));
      setIndex(i);
      setPaletteOpen(false);
    },
    [questions, flushDebounced],
  );

  const change = useCallback(
    (next: Draft) => {
      if (!q) return;
      setDrafts((d) => ({ ...d, [q.id]: next }));
      draftsRef.current = { ...draftsRef.current, [q.id]: next };
      schedule(q.id);
    },
    [q, schedule],
  );

  const saveNext = useCallback(async () => {
    if (!q) return;
    if (debounce.current) await flushDebounced();
    else await persist(q.id);
    if (index < questions.length - 1) await go(index + 1);
  }, [q, index, questions.length, flushDebounced, persist, go]);

  const markNext = useCallback(async () => {
    if (!q) return;
    setMarked((m) => ({ ...m, [q.id]: true }));
    markedRef.current = { ...markedRef.current, [q.id]: true };
    if (debounce.current) window.clearTimeout(debounce.current.timer);
    debounce.current = null;
    await persist(q.id);
    if (index < questions.length - 1) await go(index + 1);
  }, [q, index, questions.length, persist, go]);

  const unmark = useCallback(async () => {
    if (!q) return;
    setMarked((m) => ({ ...m, [q.id]: false }));
    markedRef.current = { ...markedRef.current, [q.id]: false };
    await persist(q.id);
  }, [q, persist]);

  const clear = useCallback(async () => {
    if (!q) return;
    const empty = { selected: [], text: "" };
    setDrafts((d) => ({ ...d, [q.id]: empty }));
    draftsRef.current = { ...draftsRef.current, [q.id]: empty };
    if (debounce.current) window.clearTimeout(debounce.current.timer);
    debounce.current = null;
    await persist(q.id);
    setAnnouncement(`Response cleared for question ${q.position}.`);
  }, [q, persist]);

  // Keyboard shortcuts.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!q || submitOpen || resumeOpen || helpOpen || paletteOpen) return;
      if (e.key === "?") {
        setHelpOpen(true);
        return;
      }
      const action = shortcutFor(e, {
        mode: "exam",
        optionCount: q.options.length,
        inTextField: isTypingTarget(e.target, e.key),
      });
      if (!action) return;
      e.preventDefault();
      if (action.kind === "choose") {
        const label = q.options[action.index]?.label;
        if (!label) return;
        const d = draftsRef.current[q.id] ?? { selected: [], text: "" };
        change({
          ...d,
          selected:
            q.type === "mcq_multi"
              ? d.selected.includes(label)
                ? d.selected.filter((s) => s !== label)
                : [...d.selected, label].sort()
              : [label],
        });
      } else if (action.kind === "next") void go(index + 1);
      else if (action.kind === "previous") void go(index - 1);
      else if (action.kind === "save_next") void saveNext();
      else if (action.kind === "mark_next") void markNext();
      else if (action.kind === "clear") void clear();
      else if (action.kind === "palette") {
        if (window.matchMedia("(min-width: 1024px)").matches)
          document.getElementById("palette-current")?.focus();
        else setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    open,
    q,
    index,
    submitOpen,
    resumeOpen,
    helpOpen,
    paletteOpen,
    change,
    go,
    saveNext,
    markNext,
    clear,
  ]);

  if (!q) return <p className="p-6 text-danger">This test has no questions.</p>;
  const draft = drafts[q.id] ?? { selected: [], text: "" };
  const label = questionLabel(q.origin, q.workflowState);
  const isMarked = marked[q.id] ?? false;
  const low = remaining !== null && remaining <= 5 * 60_000;

  const palette = (
    <div className="flex flex-col gap-4">
      {subjects.length > 1 ? (
        <div role="group" aria-label="Show questions from" className="flex flex-wrap gap-1.5">
          {[{ code: "all", name: "All", count: questions.length }, ...subjects].map((s) => (
            <button
              key={s.code}
              type="button"
              aria-pressed={subject === s.code}
              onClick={() => setSubject(s.code)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold ${
                subject === s.code
                  ? "bg-ink text-canvas"
                  : "border border-line-strong text-ink hover:bg-surface-muted"
              }`}
            >
              {s.name} <span className="tabular">({s.count})</span>
            </button>
          ))}
        </div>
      ) : null}
      <PaletteGrid
        items={paletteItems}
        currentId={q.id}
        onSelect={(id) => void go(questions.findIndex((x) => x.id === id))}
      />
      <PaletteLegend counts={counts} />
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-base font-semibold text-ink">{attempt.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <Tag tone="accent" title={PRACTICE_FORMAT_DETAIL}>
                {PRACTICE_FORMAT_LABEL}
              </Tag>
              <span className="text-xs text-ink-muted" role="status">
                {!sync.online || sync.pending > 0
                  ? `Offline · ${sync.pending} saved on this device`
                  : saveState === "saving"
                    ? "Saving…"
                    : saveState === "saved"
                      ? "All answers saved"
                      : ""}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {remaining !== null && open ? (
              <p
                role="timer"
                aria-live="off"
                aria-label={`Time left ${formatClock(remaining)}`}
                className={`tabular flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-lg font-semibold ${
                  low ? "bg-danger-soft text-danger" : "bg-surface-muted text-ink"
                }`}
              >
                <Icon name="clock" className="h-4 w-4" />
                {formatClock(remaining)}
              </p>
            ) : null}
            <Button onClick={() => setSubmitOpen(true)} disabled={!open || submitting}>
              Submit
            </Button>
          </div>
        </div>
      </header>

      {!sync.online || sync.pending > 0 ? (
        <div
          role="status"
          className="border-b border-warning bg-warning-soft px-4 py-2 text-sm text-warning"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-2">
            <Icon name="wifiOff" className="h-4 w-4" />
            You appear to be offline. Your answers are kept on this device and will be sent when you
            reconnect. Keep this tab open.
          </div>
        </div>
      ) : null}

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[1fr_320px]">
        <section aria-labelledby="question-heading" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="question-heading" className="text-sm font-semibold text-ink">
                Question {q.position} of {questions.length}
                {q.subject ? (
                  <span className="font-normal text-ink-muted"> · {q.subject.name}</span>
                ) : null}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-muted">{markingText(q.marking)}</span>
                <Tag tone={label.tone} title={label.detail}>
                  {label.text}
                </Tag>
              </div>
            </div>
            <QuestionView
              question={q}
              draft={draft}
              disabled={!open || submitting}
              onChange={change}
            />
            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
              >
                {error}
              </p>
            ) : null}
            <p className="text-xs text-ink-muted">
              Status: {PALETTE_META[states[index] ?? "not_visited"].label}. Answers save as you
              choose them.
            </p>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-surface px-4 py-3 sm:static sm:mx-0 sm:rounded-2xl sm:border">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => void saveNext()}
                disabled={!open || submitting}
                aria-keyshortcuts="S"
              >
                {index < questions.length - 1 ? "Save & next" : "Save"}
              </Button>
              {isMarked ? (
                <Button
                  variant="secondary"
                  onClick={() => void unmark()}
                  disabled={!open || submitting}
                >
                  Unmark review
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => void markNext()}
                  disabled={!open || submitting}
                  aria-keyshortcuts="M"
                >
                  Mark for review & next
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => void clear()}
                disabled={!open || submitting}
                aria-keyshortcuts="X"
              >
                Clear response
              </Button>
              <span className="flex-1" />
              <Button
                variant="secondary"
                onClick={() => void go(index - 1)}
                disabled={index === 0}
                aria-keyshortcuts="P"
              >
                <Icon name="chevronLeft" className="h-4 w-4" /> Previous
              </Button>
              <Button
                variant="secondary"
                className="lg:hidden"
                onClick={() => setPaletteOpen(true)}
                aria-keyshortcuts="G"
              >
                <Icon name="grid" className="h-4 w-4" /> Questions
                <span className="tabular text-ink-muted">
                  {answeredCount(counts)}/{questions.length}
                </span>
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 text-ink-muted hover:text-ink"
            >
              <Icon name="keyboard" className="h-4 w-4" /> Keyboard shortcuts
            </button>
            <Link
              href={demo?.exitHref ?? "/dashboard"}
              className="inline-flex min-h-10 items-center text-ink-muted underline hover:text-ink"
            >
              Leave for now (the timer keeps running)
            </Link>
          </div>
        </section>

        <aside aria-label="Question palette" className="hidden lg:block">
          <div className="sticky top-20 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink" id="palette-current" tabIndex={-1}>
              Questions
            </h2>
            {palette}
          </div>
        </aside>
      </div>

      <Dialog
        open={paletteOpen}
        title="Questions"
        onClose={() => setPaletteOpen(false)}
        labelledBy="palette-title"
      >
        {palette}
        <Button variant="secondary" onClick={() => setPaletteOpen(false)}>
          Close
        </Button>
      </Dialog>

      <Dialog
        open={submitOpen}
        title="Submit this test?"
        onClose={() => setSubmitOpen(false)}
        labelledBy="submit-title"
      >
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
          {(["answered", "answered_marked", "marked", "not_answered", "not_visited"] as const).map(
            (s) => (
              <div key={s} className="contents">
                <dt className="text-ink">{PALETTE_META[s].label}</dt>
                <dd className="tabular text-right font-semibold text-ink">{counts[s]}</dd>
              </div>
            ),
          )}
        </dl>
        <p className="text-sm text-ink-muted">
          {answeredCount(counts)} of {questions.length} answered. In the {PRACTICE_FORMAT_LABEL},
          answered questions marked for review are scored. You cannot change answers after
          submitting.
        </p>
        {sync.pending > 0 ? (
          <p className="text-sm font-medium text-warning">
            {sync.pending} {sync.pending === 1 ? "answer has" : "answers have"} not reached the
            server yet.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setSubmitOpen(false)} disabled={submitting}>
            Return to test
          </Button>
          <Button onClick={() => void submit(false)} disabled={submitting}>
            {submitting ? "Submitting…" : "Submit test"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={resumeOpen}
        title="Welcome back"
        onClose={() => setResumeOpen(false)}
        labelledBy="resume-title"
      >
        <p className="text-sm text-ink">
          Your answers so far are saved: {answeredCount(counts)} of {questions.length} answered.
          {remaining !== null ? ` Time left: ${formatClock(remaining)}.` : ""} The timer kept
          running while you were away.
        </p>
        <div className="flex justify-end">
          <Button onClick={() => setResumeOpen(false)}>Resume test</Button>
        </div>
      </Dialog>

      <Dialog
        open={helpOpen}
        title="Keyboard shortcuts"
        onClose={() => setHelpOpen(false)}
        labelledBy="help-title"
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {SHORTCUT_HELP.filter((h) => !h.practice).map((h) => (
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
        <p className="text-xs text-ink-muted">Shortcuts do nothing while you type an answer.</p>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setHelpOpen(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
