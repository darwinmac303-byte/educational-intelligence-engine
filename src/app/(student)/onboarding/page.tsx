import type { Metadata } from "next";
import Link from "next/link";
import { SelectField } from "@/components/student/SelectField";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { CLASS_OPTIONS } from "@/lib/student/contexts";
import { listActiveTracks } from "@/server/curriculum";
import { requireStudent } from "@/server/student/context";
import { completeOnboardingAction } from "./actions";

export const metadata: Metadata = { title: "Set up your study plan" };

const ERRORS: Record<string, string> = {
  invalid_input: "Some details were not valid. Please check and try again.",
  internal: "Something went wrong. Please try again.",
};

/**
 * S-04: first-run setup on one page (works without JavaScript). Only exams
 * open to this account are offered; nothing is activated here.
 */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireStudent("/onboarding");
  const [tracks, params] = await Promise.all([listActiveTracks(session.client), searchParams]);
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.internal) : undefined;
  const current = session.current;
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-canvas">
      <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand font-serif text-base font-semibold text-on-strong"
            >
              E
            </span>
            <span className="font-semibold text-ink">EIE</span>
          </span>
          <Link
            href="/dashboard"
            className="text-sm font-medium text-ink-muted underline hover:text-ink"
          >
            Skip for now
          </Link>
        </div>

        <header className="flex flex-col gap-2">
          <p className="text-xs font-semibold tracking-wider text-brand uppercase">Welcome</p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Set up your study plan
          </h1>
          <p className="text-base leading-7 text-ink-muted">
            Tell EIE which exam you are preparing for. Everything you see, from chapters to tests,
            follows this choice, and you can add another exam later.
          </p>
        </header>

        {error ? <Notice tone="error">{error}</Notice> : null}

        {!tracks.ok || tracks.value.length === 0 ? (
          <Notice tone="info">No exam is open to this account yet.</Notice>
        ) : (
          <form action={completeOnboardingAction} className="flex flex-col gap-6">
            <fieldset className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <legend className="px-1 text-sm font-semibold text-ink">1. About you</legend>
              <Field
                label="Your name"
                name="displayName"
                defaultValue={session.profile?.displayName ?? ""}
                maxLength={80}
                autoComplete="given-name"
                required
              />
              <SelectField
                label="Class"
                name="classLevel"
                defaultValue={session.profile?.classLevel ?? ""}
                hint="CBSE chapters follow your class. Class 8 is not available yet."
              >
                <option value="">Not set</option>
                {CLASS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </SelectField>
            </fieldset>

            <fieldset className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <legend className="px-1 text-sm font-semibold text-ink">2. Your exam</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {tracks.value.map((t, i) => (
                  <label
                    key={t.id}
                    className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line-strong/60 px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
                  >
                    <input
                      type="radio"
                      name="trackId"
                      value={t.id}
                      required
                      defaultChecked={current ? current.trackCode === t.code : i === 0}
                      className="h-4 w-4 accent-[var(--color-brand)]"
                    />
                    <span className="flex flex-col">
                      <span className="font-semibold text-ink">{t.name}</span>
                      <span className="text-xs text-ink-muted">{t.boardName}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-ink-muted">
                Exams are kept separate: practice, tests and progress never mix between them.
              </p>
            </fieldset>

            <fieldset className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <legend className="px-1 text-sm font-semibold text-ink">
                3. When is your exam? (optional)
              </legend>
              <Field
                label="Target exam year"
                name="targetYear"
                type="number"
                min={2025}
                max={2100}
                placeholder={String(year + 1)}
              />
            </fieldset>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-ink-muted">
                This is a development build with synthetic accounts only.
              </p>
              <Button type="submit">Start studying</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
