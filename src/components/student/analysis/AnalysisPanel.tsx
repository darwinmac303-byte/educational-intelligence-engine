import Link from "next/link";
import { readableName } from "@/lib/student/format";
import type { UnitStats, WeaknessReport } from "@/server/engine";
import { Tag } from "../Tag";

const LABEL: Record<UnitStats["confidence"], string> = {
  insufficient: "Not enough evidence",
  low: "Lowest so far, not yet a clear weakness",
  moderate: "Likely focus area",
  high: "Focus area",
};

function evidence(u: UnitStats): string {
  // No comparison with "an average student": the difficulty labels are not
  // calibrated on real students yet, so such a number would be invented.
  return `${u.correct} of ${u.items} right over ${u.sessions} session${u.sessions === 1 ? "" : "s"}`;
}

/** Subject codes are lower-case words ("physics"); show them as names. */
function displayName(code: string): string {
  return code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * The analysis of one context. Confirmed and preliminary results are shown
 * separately and never mixed (AI_ARCHITECTURE §8.5); provisional thresholds
 * are labelled.
 */
export function AnalysisPanel({ report }: { report: WeaknessReport }) {
  return (
    <section
      aria-labelledby="analysis-heading"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="analysis-heading" className="text-base font-semibold text-ink">
          Analysis
        </h2>
        <Tag title={report.framework.provisional.join("; ")}>
          Rules {report.framework.version} · some thresholds provisional
        </Tag>
      </div>
      {report.overall.items === 0 ? (
        <p className="text-sm text-ink-muted">
          Not enough attempts yet.{" "}
          <Link href="/practice" className="font-medium text-brand underline">
            Start practising
          </Link>{" "}
          to see your analysis.
        </p>
      ) : (
        <p className="text-sm text-ink">
          {`${report.overall.correct} of ${report.overall.items} question${report.overall.items === 1 ? "" : "s"} right over ${report.overall.sessions} session${report.overall.sessions === 1 ? "" : "s"}.`}
        </p>
      )}

      {report.weakestChapters.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">Chapters to look at</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {report.weakestChapters.map((c) => (
              <li key={c.code} className="rounded-xl bg-surface-muted px-3 py-2">
                <span className="font-medium text-ink">{readableName(c.name)}</span>:{" "}
                {LABEL[c.confidence]}. {evidence(c)}.
              </li>
            ))}
          </ul>
        </div>
      ) : report.overall.items > 0 ? (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-ink">Not enough evidence yet to name weak chapters.</p>
          {report.nextEvidence.length > 0 ? (
            <ul className="list-disc pl-5 text-ink-muted">
              {report.nextEvidence.map((n) => (
                <li key={n.chapterName}>
                  {readableName(n.chapterName)}: answer {n.items} more question
                  {n.items === 1 ? "" : "s"}
                  {n.sessions > 0
                    ? ` in ${n.sessions} more session${n.sessions === 1 ? "" : "s"}`
                    : ""}
                  .
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {report.weakestSubject ? (
        <p className="text-sm text-ink">
          Lowest subject so far:{" "}
          <span className="font-medium">{displayName(report.weakestSubject.name)}</span> (
          {LABEL[report.weakestSubject.confidence]}).
        </p>
      ) : null}

      {report.preliminaryChapters.length > 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong p-3">
          <h3 className="text-sm font-semibold text-ink">
            Preliminary, lowest so far, not a confirmed weakness
          </h3>
          <ul className="mt-1 flex flex-col gap-1 text-sm text-ink-muted">
            {report.preliminaryChapters.map((c) => (
              <li key={c.code}>
                {readableName(c.name)}: based on {c.items} question{c.items === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
