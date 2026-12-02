const LABELS: Record<string, { text: string; className: string }> = {
  draft: { text: "Draft · not yet confirmed", className: "bg-amber-100 text-amber-900" },
  confirmed: { text: "Confirmed", className: "bg-green-100 text-green-900" },
  superseded: { text: "Superseded", className: "bg-surface-muted text-ink-muted" },
  retired: { text: "Retired", className: "bg-surface-muted text-ink-muted" },
};

export function StatusBadge({ status }: { status: string }) {
  const label = LABELS[status] ?? { text: status, className: "bg-surface-muted text-ink" };
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${label.className}`}>
      {label.text}
    </span>
  );
}
