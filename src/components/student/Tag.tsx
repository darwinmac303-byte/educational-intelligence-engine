import type { ReactNode } from "react";

export type TagTone = "neutral" | "brand" | "success" | "warning" | "danger" | "review" | "accent";

const TONES: Record<TagTone, string> = {
  neutral: "bg-surface-muted text-ink-muted",
  brand: "bg-brand-soft text-brand-strong",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  review: "bg-review-soft text-review",
  accent: "bg-accent-soft text-accent",
};

/** A small status label. Text always carries the meaning; colour only supports it. */
export function Tag({
  tone = "neutral",
  title,
  children,
}: {
  tone?: TagTone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
