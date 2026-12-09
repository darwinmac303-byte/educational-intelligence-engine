import type { ChapterEvidence } from "@/lib/student/evidence";
import { CHAPTER_MINIMUM } from "@/lib/student/evidence";

/**
 * How much evidence a chapter has against the approved minimums. Two
 * segmented rows (answers, sessions) so the slower requirement is visible.
 * It measures evidence only, never mastery.
 */
export function EvidenceMeter({
  evidence,
  compact = false,
}: {
  evidence: ChapterEvidence;
  compact?: boolean;
}) {
  const items = Math.min(evidence.items, CHAPTER_MINIMUM.items);
  const sessions = Math.min(evidence.sessions, CHAPTER_MINIMUM.sessions);
  const label = `Evidence: ${items} of ${CHAPTER_MINIMUM.items} answers, ${sessions} of ${CHAPTER_MINIMUM.sessions} sessions`;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(evidence.fraction * 100)}
        className="flex flex-col gap-1"
      >
        <div className="flex gap-0.5" aria-hidden="true">
          {Array.from({ length: CHAPTER_MINIMUM.items }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full ${i < items ? "bg-brand" : "bg-surface-muted ring-1 ring-line ring-inset"}`}
            />
          ))}
        </div>
        {compact ? null : (
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: CHAPTER_MINIMUM.sessions }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 w-8 rounded-full ${i < sessions ? "bg-accent" : "bg-surface-muted ring-1 ring-line ring-inset"}`}
              />
            ))}
          </div>
        )}
      </div>
      <p className="text-xs text-ink-muted">
        <span className="font-semibold text-ink">{evidence.label}</span>
        {evidence.state === "none" ? null : ` · ${evidence.detail}`}
      </p>
    </div>
  );
}
