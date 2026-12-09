import type { Metadata } from "next";
import { Tag } from "@/components/student/Tag";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { SelectField } from "@/components/student/SelectField";
import { listActiveTracks } from "@/server/curriculum";
import { requireStudent } from "@/server/student/context";
import { addExamAction, makeCurrentExamAction, updateTargetYearAction } from "../actions";

export const metadata: Metadata = { title: "Exams" };

const SAVED: Record<string, string> = {
  current: "Your current exam changed. Home, Learn and Practice now follow it.",
  year: "Target year saved.",
  added: "Exam added.",
};
const ERRORS: Record<string, string> = {
  invalid_input: "That was not valid. Check the year (from 2025) or the exam.",
  conflict: "You already have that exam.",
  switch: "Could not change your current exam. Please try again.",
};

/** Exams (study contexts): which is current, target years, adding one. Only exams open to this account are offered. */
export default async function ExamSettings({ searchParams }: PageProps<"/settings/exams">) {
  const session = await requireStudent("/settings/exams");
  const sp = await searchParams;
  const tracks = await listActiveTracks(session.client);
  const mine = new Set(session.enrollments.map((e) => e.trackId));
  const addable = tracks.ok ? tracks.value.filter((t) => !mine.has(t.id)) : [];
  const year = new Date().getFullYear();
  const contextFor = new Map(session.contexts.map((c) => [c.enrollmentId, c]));

  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Exams
      </h1>
      <p className="text-sm text-ink-muted">
        Each exam is studied separately: its syllabus, practice, tests and progress never mix with
        another.
      </p>
      {typeof sp.saved === "string" && SAVED[sp.saved] ? (
        <Notice tone="info">{SAVED[sp.saved]}</Notice>
      ) : null}
      {typeof sp.error === "string" ? (
        <Notice tone="error">
          {ERRORS[sp.error] ?? "Something went wrong. Please try again."}
        </Notice>
      ) : null}
      {session.enrollmentsFailed ? <Notice tone="error">Could not load your exams.</Notice> : null}

      {session.enrollments.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-muted px-4 py-6 text-center text-sm text-ink-muted">
          You have not chosen an exam yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {session.enrollments.map((e) => {
            const ctx = contextFor.get(e.id);
            return (
              <li
                key={e.id}
                className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{ctx?.label ?? e.trackName}</span>
                    {e.isPrimary ? <Tag tone="brand">Current</Tag> : null}
                    {ctx && !ctx.complete ? <Tag tone="warning">Set your class</Tag> : null}
                  </div>
                  {e.isPrimary ? null : (
                    <form action={makeCurrentExamAction}>
                      <input type="hidden" name="enrollmentId" value={e.id} />
                      <Button type="submit" variant="secondary">
                        Make current<span className="sr-only"> exam: {e.trackName}</span>
                      </Button>
                    </form>
                  )}
                </div>
                <form action={updateTargetYearAction} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="enrollmentId" value={e.id} />
                  <Field
                    id={`year-${e.id}`}
                    label="Target exam year"
                    name="targetYear"
                    type="number"
                    inputMode="numeric"
                    min={2025}
                    max={year + 6}
                    defaultValue={e.targetYear ?? ""}
                  />
                  <Button type="submit" variant="ghost">
                    Save year<span className="sr-only"> for {e.trackName}</span>
                  </Button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-ink-muted">
        Removing an exam is not available yet. Your answers in every exam are kept.
      </p>

      <section
        aria-labelledby="add-exam"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="add-exam" className="text-base font-semibold text-ink">
          Add an exam
        </h2>
        {!tracks.ok ? (
          <p className="text-sm text-ink-muted">{tracks.error.message}</p>
        ) : addable.length === 0 ? (
          <p className="text-sm text-ink-muted">
            You already have every exam open to your account.
          </p>
        ) : (
          <form
            action={addExamAction}
            className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
          >
            <SelectField label="Exam" name="trackId" required defaultValue="">
              <option value="" disabled>
                Choose an exam
              </option>
              {addable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
            <Field
              id="add-year"
              label="Target year"
              name="targetYear"
              type="number"
              inputMode="numeric"
              min={2025}
              max={year + 6}
            />
            <Button type="submit">Add exam</Button>
          </form>
        )}
      </section>
    </>
  );
}
