import type { ReactNode } from "react";

/**
 * One status vocabulary for content, engine and platform state
 * (docs/architecture/PLATFORM_ARCHITECTURE.md §2.4). Every tone's text and
 * background pair is in the contrast test (src/lib/design/tokens.test.ts).
 */
export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger" | "accent";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-ink-muted ring-line",
  brand: "bg-brand-soft text-brand-strong ring-brand/20",
  success: "bg-success-soft text-success ring-success/20",
  warning: "bg-warning-soft text-warning ring-warning/20",
  danger: "bg-danger-soft text-danger ring-danger/20",
  accent: "bg-accent-soft text-accent ring-accent/20",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
