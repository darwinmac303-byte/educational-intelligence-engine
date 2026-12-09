"use client";

import { PALETTE_META, PALETTE_STATES, type PaletteState } from "@/lib/student/palette";

const STYLE: Record<PaletteState, string> = {
  not_visited: "rounded-md border border-line-strong bg-surface text-ink",
  not_answered: "rounded-md border border-danger border-b-4 bg-danger-soft text-danger",
  answered: "rounded-md border border-success bg-success text-on-strong",
  marked: "rounded-full border border-review bg-review text-on-strong",
  answered_marked: "rounded-full border border-review bg-review text-on-strong",
};

/** The state's shape at a small size, for the legend. */
export function StateSwatch({
  state,
  children,
}: {
  state: PaletteState;
  children?: React.ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center text-[11px] font-semibold ${STYLE[state]}`}
    >
      {children}
      {state === "answered" || state === "answered_marked" ? (
        <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-success text-[9px] leading-none text-on-strong ring-2 ring-surface">
          ✓
        </span>
      ) : null}
    </span>
  );
}

export function PaletteLegend({ counts }: { counts: Record<PaletteState, number> }) {
  return (
    <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-1">
      {PALETTE_STATES.map((s) => (
        <li key={s} className="flex items-center gap-2.5">
          <StateSwatch state={s}>{counts[s]}</StateSwatch>
          <span className="text-ink">
            {PALETTE_META[s].label}
            <span className="sr-only">: {counts[s]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export type PaletteItem = {
  readonly id: string;
  readonly position: number;
  readonly state: PaletteState;
  readonly subjectName: string | null;
};

/** The question grid: number, shape and colour, with the state in the accessible name. */
export function PaletteGrid({
  items,
  currentId,
  onSelect,
}: {
  items: readonly PaletteItem[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <ol className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
      {items.map((item) => {
        const current = item.id === currentId;
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={current ? "step" : undefined}
              aria-label={`Question ${item.position}, ${PALETTE_META[item.state].label}${item.subjectName ? `, ${item.subjectName}` : ""}`}
              className={`relative flex h-11 w-full min-w-11 items-center justify-center text-sm font-semibold ${STYLE[item.state]} ${
                current ? "outline-2 outline-offset-2 outline-ink" : ""
              }`}
            >
              {item.position}
              {item.state === "answered" || item.state === "answered_marked" ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-success text-[10px] leading-none text-on-strong ring-2 ring-surface"
                >
                  ✓
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
