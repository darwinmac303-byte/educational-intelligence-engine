import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StateSwatch } from "@/components/student/runner/Palette";
import { SelectField } from "@/components/student/SelectField";
import { Tag } from "@/components/student/Tag";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { PRACTICE_FORMAT_DETAIL, PRACTICE_FORMAT_LABEL } from "@/lib/student/content-label";
import { signed } from "@/lib/student/format";
import { PALETTE_META, PALETTE_STATES } from "@/lib/student/palette";
import { SHORTCUT_HELP } from "@/lib/student/shortcuts";
import { findTestFormat } from "@/lib/student/tests";
import { getOfficialMarking } from "@/server/exams";
import { readStartError, requireStudent } from "@/server/student/context";
import { getContextSyllabus } from "@/server/student/syllabus";
import { startAttemptAction } from "../../practice/actions";

export const metadata: Metadata = { title: "Test instructions" };

const TYPE_NAMES: Record<string, string> = {
  mcq_single: "Single-correct multiple choice",
  mcq_multi: "Multiple-correct multiple choice",
  integer: "Integer answer",
  numerical: "Numerical answer",
  assertion_reason: "Assertion and reason",
};

/** S-16: instructions and setup before a timed test starts. */
export default async function TestInstructionsPage({
  params,
  searchParams,
}: PageProps<"/tests/[testKey]">) {
  const { testKey } = await params;
  const format = findTestFormat(testKey);
  if (!format) notFound();
  const session = await requireStudent(`/tests/${format.key}`);
  const sp = await searchParams;
  const error = await readStartError(typeof sp.failed === "string" ? sp.failed : undefined);
  const ctx = session.current;
  if (!ctx)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Tests" title={format.title} />
        <LinkButton href="/onboarding">Choose your exam first</LinkButton>
      </div>
    );
  const [marking, syllabus] = await Promise.all([
    getOfficialMarking(session.client, ctx.trackCode),
    getContextSyllabus(session.client, ctx),
  ]);
  const schemes = marking.ok ? marking.value : [];
  const subjects = syllabus.ok ? syllabus.value.subjects : [];
  const chapterParam = typeof sp.chapter === "string" ? sp.chapter : "";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Tests · ${ctx.label}`}
        title={format.title}
        description={format.summary}
        actions={
          <LinkButton href="/tests" variant="secondary">
            All tests
          </LinkButton>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="instructions"
          className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="instructions" className="text-lg font-semibold text-ink">
              Instructions
            </h2>
            <Tag tone="accent" title={PRACTICE_FORMAT_DETAIL}>
              {PRACTICE_FORMAT_LABEL}
            </Tag>
          </div>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-6 text-ink">
            <li>
              The timer runs on the server. It keeps running if you close the tab, and the test is
              submitted automatically when time runs out.
            </li>
            <li>
              Your answer is saved as soon as you choose it. If the connection drops, answers are
              kept on this device and sent when you reconnect.
            </li>
            <li>
              <strong>Save &amp; next</strong> moves on. <strong>Mark for review &amp; next</strong>{" "}
              flags the question to return to. <strong>Clear response</strong> removes your answer.
            </li>
            <li>
              In the {PRACTICE_FORMAT_LABEL}, answered questions that are marked for review are
              scored.
            </li>
            <li>Answers and explanations appear only after you submit.</li>
            <li>
              This is not an official exam pattern. Questions are synthetic development items, not
              official exam questions, and they have not been reviewed yet.
            </li>
          </ol>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink">Question palette</h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {PALETTE_STATES.map((s) => (
                <li key={s} className="flex items-center gap-2.5 text-sm text-ink">
                  <StateSwatch state={s}>1</StateSwatch>
                  {PALETTE_META[s].label}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink">Marking</h3>
            {schemes.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No official marking scheme is loaded for {ctx.trackName}, so timed tests cannot
                start.
              </p>
            ) : (
              <>
                <ul className="flex flex-col gap-1 text-sm text-ink">
                  {schemes.map((m) => (
                    <li key={m.code}>
                      {m.appliesTo.map((t) => TYPE_NAMES[t] ?? t).join(", ")}: {signed(m.correct)}{" "}
                      correct, {signed(m.incorrect)} wrong, {signed(m.unanswered)} unanswered
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-muted">
                  Question types without a scheme above use unofficial practice marking, and each
                  question says so.
                </p>
              </>
            )}
          </div>

          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-ink">Keyboard shortcuts</summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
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
          </details>
        </section>

        <section
          aria-labelledby="setup"
          className="flex h-fit flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <h2 id="setup" className="text-lg font-semibold text-ink">
            Set up
          </h2>
          {schemes.length === 0 || subjects.length === 0 ? (
            <p className="text-sm text-ink-muted">
              {schemes.length === 0
                ? "Timed tests are not available for this exam yet."
                : "There is no syllabus content for this exam yet."}
            </p>
          ) : (
            <form action={startAttemptAction} className="flex flex-col gap-4">
              <input type="hidden" name="track" value={ctx.trackCode} />
              <input type="hidden" name="mode" value="exam" />
              <input type="hidden" name="returnTo" value={`/tests/${format.key}`} />
              {format.scope === "chapter" ? (
                <SelectField label="Chapter" name="chapter" required defaultValue={chapterParam}>
                  <option value="">Choose a chapter</option>
                  {subjects.map((s) => (
                    <optgroup key={s.code} label={s.name}>
                      {s.units
                        .flatMap((u) => u.chapters)
                        .map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </SelectField>
              ) : (
                <SelectField
                  label="Subject"
                  name="subject"
                  required={format.scope === "subject"}
                  defaultValue=""
                >
                  {format.scope === "subject" ? (
                    <option value="">Choose a subject</option>
                  ) : (
                    <option value="">All subjects</option>
                  )}
                  {subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              )}
              {format.adjustable ? (
                <>
                  <Field
                    label="Number of questions"
                    name="count"
                    type="number"
                    min={1}
                    max={90}
                    defaultValue={format.questions}
                    required
                  />
                  <Field
                    label="Time limit (minutes)"
                    name="durationMinutes"
                    type="number"
                    min={1}
                    max={180}
                    defaultValue={format.minutes}
                    required
                  />
                </>
              ) : (
                <>
                  <input type="hidden" name="count" value={format.questions} />
                  <input type="hidden" name="durationMinutes" value={format.minutes} />
                  <p className="text-sm text-ink">
                    <span className="font-semibold">{format.questions} questions</span> ·{" "}
                    <span className="font-semibold">{format.minutes} minutes</span>
                    <span className="block text-xs text-ink-muted">
                      Fewer questions if the bank has fewer for this choice.
                    </span>
                  </p>
                </>
              )}
              <label className="flex items-start gap-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  name="ack"
                  required
                  className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]"
                />
                I have read the instructions.
              </label>
              <Button type="submit">Start test</Button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
