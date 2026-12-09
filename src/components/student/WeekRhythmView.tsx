import type { WeekRhythm } from "@/lib/student/week";

/** This week's study days (Monday to Sunday, IST) against the student's target. No streaks. */
export function WeekRhythmView({ rhythm }: { rhythm: WeekRhythm }) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-7 gap-1.5" aria-label="Study days this week">
        {rhythm.days.map((d) => (
          <li key={d.key} className="flex flex-col items-center gap-1">
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold ${
                d.studied
                  ? "bg-brand text-on-strong"
                  : d.isFuture
                    ? "border border-dashed border-line-strong text-ink-muted"
                    : "border border-line-strong bg-surface text-ink-muted"
              } ${d.isToday ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
            >
              {d.label.slice(0, 1)}
            </span>
            <span className="text-[11px] text-ink-muted">
              {d.label}
              <span className="sr-only">
                {d.studied ? ": studied" : d.isFuture ? ": later this week" : ": no study"}
                {d.isToday ? " (today)" : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-ink">
        <span className="tabular font-semibold">{rhythm.studiedDays}</span> of{" "}
        <span className="tabular font-semibold">{rhythm.target}</span> study days this week
        {rhythm.targetMet ? " · target reached" : ""}
      </p>
    </div>
  );
}
