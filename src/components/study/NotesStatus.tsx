import { Icon } from "@/components/ui/Icon";

/** Tag for the JEE short notes (owner wording, 2026-12-11). Never says verified or approved: they have no human approval yet. */
export const NOTES_STATUS_LABEL = "AI-generated";

/**
 * The notice shown on every notes page (wording set by the owner on
 * 2026-12-11). The cover page that opens every chapter PDF carries the full
 * AI-drafted / not-human-reviewed status.
 */
export function NotesStatus() {
  return (
    <aside
      aria-label="About these notes"
      className="flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm leading-6 text-ink"
    >
      <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <p>
        <strong className="font-semibold">AI-generated notes.</strong> Accuracy might slightly
        differ, but they are helpful for quick revision.
      </p>
    </aside>
  );
}
