/**
 * A single figure with its label and where it comes from. `value: null`
 * renders the honest empty state instead of a number (CLAUDE.md §5.3): a
 * tile never shows a placeholder or invented figure.
 */
export function StatTile({
  label,
  value,
  hint,
  emptyText = "No data yet",
  source,
}: {
  label: string;
  value: number | string | null;
  hint?: string;
  emptyText?: string;
  source?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm font-medium text-ink-muted">{label}</p>
      {value === null ? (
        <p className="text-base font-medium text-ink-muted">{emptyText}</p>
      ) : (
        <p className="tabular text-3xl font-semibold tracking-tight text-ink">
          {typeof value === "number" ? value.toLocaleString("en-IN") : value}
        </p>
      )}
      {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
      {source ? <p className="text-xs text-ink-muted">Source: {source}</p> : null}
    </div>
  );
}
