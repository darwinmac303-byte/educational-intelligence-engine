import type { ReactNode } from "react";

/**
 * Accessible data table: a caption (visible or screen-reader only), header
 * cells with scope, and horizontal scrolling on narrow screens inside a
 * focusable region so keyboard users can scroll it.
 */
export function Table({
  caption,
  captionHidden = false,
  head,
  numericColumns = [],
  children,
}: {
  caption: string;
  captionHidden?: boolean;
  head: readonly ReactNode[];
  /** Column indexes whose header aligns right, over right-aligned numbers. */
  numericColumns?: readonly number[];
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      // aria-labelledby to the caption does not name the region in Chromium,
      // so the region carries the caption text itself.
      aria-label={caption}
      // Focusable so keyboard users can scroll the table when it overflows.
      tabIndex={0}
      className="overflow-x-auto rounded-xl border border-line"
    >
      <table className="w-full min-w-[560px] border-collapse text-left text-sm">
        <caption
          className={
            captionHidden ? "sr-only" : "px-4 py-3 text-left text-sm font-medium text-ink-muted"
          }
        >
          {caption}
        </caption>
        <thead className="bg-surface-muted text-xs tracking-wide text-ink-muted uppercase">
          <tr>
            {head.map((h, i) => (
              <th
                key={i}
                scope="col"
                className={`px-4 py-2.5 font-semibold ${numericColumns.includes(i) ? "text-right" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line bg-surface">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, numeric = false }: { children: ReactNode; numeric?: boolean }) {
  return (
    <td className={`px-4 py-3 align-top text-ink ${numeric ? "tabular text-right" : ""}`}>
      {children}
    </td>
  );
}

export function Th({ children }: { children: ReactNode }) {
  return (
    <th scope="row" className="px-4 py-3 text-left align-top font-medium text-ink">
      {children}
    </th>
  );
}
