import Link from "next/link";
import type { UnitStats, WeaknessReport } from "@/server/engine";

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

/** Confirmed and preliminary results are shown separately and never mixed (AI_ARCHITECTURE §8.5). */
export function AnalysisPanel({
  trackName,
  report,
}: {
  trackName: string;
  report: WeaknessReport;
}) {
  return (
    <section aria-labelledby={`analysis-${report.trackCode}`} className="flex flex-col gap-3">
      <h3 id={`analysis-${report.trackCode}`} className="font-semibold">
        {trackName}
      </h3>
      {report.overall.items === 0 ? (
        <p className="text-ink-muted">
          Not enough attempts yet.{" "}
          <Link href="/practice" className="underline">
            Start practising
          </Link>{" "}
          to see your analysis.
        </p>
      ) : (
        <p className="text-ink-muted">
          {`${report.overall.correct} of ${report.overall.items} question${report.overall.items === 1 ? "" : "s"} right over ${report.overall.sessions} session${report.overall.sessions === 1 ? "" : "s"}.`}
        </p>
      )}

      {report.weakestChapters.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold">Chapters to look at</h4>
          <ul className="flex flex-col gap-2">
            {report.weakestChapters.map((c) => (
              <li key={c.code}>
                <span className="font-medium">{c.name}</span>: {LABEL[c.confidence]}. {evidence(c)}.
              </li>
            ))}
          </ul>
        </div>
      ) : report.overall.items > 0 ? (
        <div>
          <p>Not enough evidence yet to name weak chapters.</p>
          {report.nextEvidence.length > 0 ? (
            <ul className="list-disc pl-5 text-ink-muted">
              {report.nextEvidence.map((n) => (
                <li key={n.chapterName}>
                  {n.chapterName}: answer {n.items} more question{n.items === 1 ? "" : "s"}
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
        <p>
          Lowest subject so far:{" "}
          <span className="font-medium">{displayName(report.weakestSubject.name)}</span> (
          {LABEL[report.weakestSubject.confidence]}).
        </p>
      ) : null}

      {report.preliminaryChapters.length > 0 ? (
        <div className="rounded-md border border-line p-3">
          <h4 className="text-sm font-semibold">
            Preliminary, lowest so far, not a confirmed weakness
          </h4>
          <ul className="flex flex-col gap-1 text-sm">
            {report.preliminaryChapters.map((c) => (
              <li key={c.code}>
                {c.name}: based on {c.items} question{c.items === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-xs text-ink-muted">
        Analysis rules {report.framework.version}. Some thresholds are provisional and may change.
      </p>
    </section>
  );
}
