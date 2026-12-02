import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { getSessionUser } from "@/server/auth";
import { listActiveTracks, listSubjects } from "@/server/curriculum";
import { listAttempts } from "@/server/exams";
import { createUserClient } from "@/server/supabase/server";
import { startAttemptAction } from "./actions";

export const metadata: Metadata = { title: "Practice and tests" };

const selectClass = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";

export default async function PracticePage({
  searchParams,
}: {
  searchParams: Promise<{ failed?: string }>;
}) {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/practice");
  const [tracks, subjects, attempts, params] = await Promise.all([
    listActiveTracks(client),
    listSubjects(client),
    listAttempts(client),
    searchParams,
  ]);
  // The message comes from a cookie set by startAttemptAction, never from the URL.
  const error = params.failed ? (await cookies()).get("eie_practice_error")?.value : undefined;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Practice and tests</h1>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Notice tone="info">
        Questions here are synthetic development items, not official exam questions, and they have
        not been reviewed yet.
      </Notice>

      <Card title="Start">
        <form action={startAttemptAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="track" className="text-sm font-medium">
              Exam track
            </label>
            <select id="track" name="track" required className={selectClass}>
              {tracks.ok
                ? tracks.value.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))
                : null}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="subject" className="text-sm font-medium">
              Subject
            </label>
            <select id="subject" name="subject" className={selectClass} defaultValue="">
              <option value="">All subjects in the track</option>
              {subjects.ok
                ? subjects.value.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))
                : null}
            </select>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Mode</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" value="practice" defaultChecked /> Practice: check
              each answer as you go
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" value="exam" /> Timed test: official marking, answers
              shown after you submit
            </label>
          </fieldset>
          <Field
            label="Number of questions"
            name="count"
            type="number"
            min={1}
            max={200}
            defaultValue={10}
          />
          <Field
            label="Time limit for a timed test (minutes)"
            name="durationMinutes"
            type="number"
            min={1}
            max={240}
            defaultValue={30}
          />
          <Button type="submit">Start</Button>
        </form>
      </Card>

      <Card title="Recent attempts">
        {!attempts.ok ? (
          <Notice tone="error">{attempts.error.message}</Notice>
        ) : attempts.value.length === 0 ? (
          <p className="text-ink-muted">No attempts yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {attempts.value.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/attempts/${a.id}`} className="font-medium underline">
                  {a.title}
                </Link>
                <span className="text-sm text-ink-muted">
                  {a.status === "in_progress"
                    ? "In progress"
                    : a.score !== null
                      ? `${a.score} / ${a.maxScore}`
                      : a.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
