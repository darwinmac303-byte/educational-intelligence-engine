"use client";

import type { AttemptQuestionView } from "@/server/exams";

export type Draft = { readonly selected: readonly string[]; readonly text: string };

export const isChoice = (type: string) =>
  type === "mcq_single" || type === "mcq_multi" || type === "assertion_reason";

export function hasAnswer(d: Draft | undefined): boolean {
  return !!d && (d.selected.length > 0 || d.text.trim() !== "");
}

/**
 * One question: stem and options (or a numerical answer box). The stem is
 * plain text for now; mathematics rendering waits on DD-O13.
 */
export function QuestionView({
  question,
  draft,
  disabled,
  onChange,
  reviewKey,
}: {
  question: AttemptQuestionView;
  draft: Draft;
  disabled: boolean;
  onChange: (next: Draft) => void;
  /** Option labels of the stored key, to mark options after checking. */
  reviewKey?: readonly string[];
}) {
  const multi = question.type === "mcq_multi";
  const inputId = `ans-${question.id}`;
  return (
    <div className="flex flex-col gap-5">
      <p className="font-serif text-[1.0625rem] leading-7 whitespace-pre-wrap text-ink">
        {question.stem}
      </p>
      {isChoice(question.type) ? (
        <fieldset disabled={disabled} className="flex flex-col gap-2.5">
          <legend className="sr-only">
            {multi ? "Options (choose one or more)" : "Options (choose one)"}
          </legend>
          {multi ? <p className="text-sm text-ink-muted">Choose one or more options.</p> : null}
          {question.options.map((o, i) => {
            const checked = draft.selected.includes(o.label);
            const isKey = reviewKey?.includes(o.label) ?? false;
            return (
              <label
                key={o.label}
                className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                  checked
                    ? "border-brand bg-brand-soft"
                    : "border-line-strong/50 bg-surface hover:border-line-strong"
                } ${isKey ? "ring-2 ring-success" : ""} ${disabled ? "cursor-default" : ""}`}
              >
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={`q-${question.id}`}
                  value={o.label}
                  checked={checked}
                  aria-keyshortcuts={`${o.label} ${i + 1}`}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      selected: multi
                        ? e.target.checked
                          ? [...draft.selected, o.label].sort()
                          : draft.selected.filter((s) => s !== o.label)
                        : [o.label],
                    })
                  }
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-brand)]"
                />
                <span className="flex flex-1 flex-wrap gap-x-2">
                  <span className="font-semibold text-ink">{o.label}.</span>
                  <span className="text-ink">{o.body}</span>
                </span>
                {isKey ? (
                  <span className="text-xs font-semibold text-success">Correct option</span>
                ) : null}
              </label>
            );
          })}
        </fieldset>
      ) : (
        <div className="flex max-w-sm flex-col gap-1.5">
          <label htmlFor={inputId} className="text-sm font-medium text-ink">
            Your answer
            {question.answerUnit ? ` (in ${question.answerUnit}, or give another unit)` : ""}
          </label>
          <input
            id={inputId}
            inputMode={question.answerUnit ? "text" : "decimal"}
            autoComplete="off"
            disabled={disabled}
            value={draft.text}
            maxLength={100}
            onChange={(e) => onChange({ ...draft, text: e.target.value })}
            className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 py-2 text-base text-ink disabled:opacity-70"
          />
        </div>
      )}
    </div>
  );
}
