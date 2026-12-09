import type { ComponentProps, ReactNode } from "react";

/** A labelled native select (keyboard and screen-reader friendly on every device). */
export function SelectField({
  label,
  name,
  hint,
  children,
  id,
  ...props
}: ComponentProps<"select"> & { label: string; name: string; hint?: ReactNode }) {
  const fieldId = id ?? `select-${name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <select
        id={fieldId}
        name={name}
        aria-describedby={hint ? `${fieldId}-hint` : undefined}
        className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 py-2 text-base text-ink"
        {...props}
      >
        {children}
      </select>
      {hint ? (
        <p id={`${fieldId}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
