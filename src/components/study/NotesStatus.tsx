import { Icon } from "@/components/ui/Icon";

/** Status of the JEE short notes. Never says verified or approved: they have no human approval yet. */
export const NOTES_STATUS_LABEL = "AI-drafted · not reviewed";

/**
 * The review status, shown on every notes page. The same disclaimer is on
 * the first page and in the footer of every PDF.
 */
export function NotesStatus({
  appendixHref,
  compact = false,
}: {
  appendixHref?: string;
  /** One short paragraph (the reader), so the pages start higher on a phone. */
  compact?: boolean;
}) {
  if (compact)
    return (
      <aside
        aria-label="Review status"
        className="flex gap-3 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm leading-6 text-ink-muted"
      >
        <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        <p>
          <strong className="font-semibold text-warning">Preview, not yet reviewed.</strong>{" "}
          AI-drafted notes that no teacher has checked; they may contain mistakes. Verify points
          tagged <strong className="font-semibold text-ink">Check</strong> first.
          {appendixHref ? (
            <>
              {" "}
              {/* A plain link: next/link would prefetch the PDF route. */}
              <a href={appendixHref} className="font-medium text-brand underline">
                Review appendix (PDF)
              </a>
            </>
          ) : null}
        </p>
      </aside>
    );
  return (
    <aside
      aria-label="Review status"
      className="flex gap-3 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm leading-6 text-ink"
    >
      <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-warning">Preview: AI-drafted notes, not yet reviewed</p>
        <p className="text-ink-muted">
          These notes were drafted by an AI and have not been checked by a teacher or subject
          expert. They need two human approvals before EIE publishes them, and they may contain
          mistakes. Check points tagged <strong className="font-semibold text-ink">Check</strong>{" "}
          first; <strong className="font-semibold text-ink">Adv only</strong>,{" "}
          <strong className="font-semibold text-ink">Main only</strong> and{" "}
          <strong className="font-semibold text-ink">Beyond syllabus</strong> mark the AI&apos;s own
          reading of the syllabus.
          {appendixHref ? (
            <>
              {" "}
              {/* A plain link: next/link would prefetch the PDF route. */}
              <a href={appendixHref} className="font-medium text-brand underline">
                Review appendix (PDF)
              </a>
            </>
          ) : null}
        </p>
      </div>
    </aside>
  );
}
