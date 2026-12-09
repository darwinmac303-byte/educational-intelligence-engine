"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";

export type SwitcherContext = {
  readonly enrollmentId: string;
  readonly label: string;
  readonly isCurrent: boolean;
  readonly complete: boolean;
};

/**
 * The study-context switcher in the top bar. One context is current (the
 * primary enrolment); switching changes it for every page. A native
 * <details>, so it works with the keyboard and without JavaScript.
 */
export function ContextSwitcher({
  contexts,
  action,
}: {
  contexts: readonly SwitcherContext[];
  action: (formData: FormData) => Promise<void>;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const current = contexts.find((c) => c.isCurrent);

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (!current)
    return (
      <Link
        href="/onboarding"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-muted"
      >
        Choose your exam
      </Link>
    );

  return (
    <details ref={ref} className="relative">
      <summary
        aria-label={`Studying for ${current.label}. Change exam`}
        className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-muted [&::-webkit-details-marker]:hidden"
      >
        <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
        <span className="max-w-[11rem] truncate sm:max-w-none">{current.label}</span>
        <Icon name="chevronDown" className="h-4 w-4 text-ink-muted" />
      </summary>
      <div className="absolute left-0 z-40 mt-2 w-72 rounded-xl border border-line bg-surface p-2 shadow-lg">
        <p className="px-2 pt-1 pb-2 text-xs font-semibold tracking-wider text-ink-muted uppercase">
          Studying for
        </p>
        <ul className="flex flex-col gap-0.5">
          {contexts.map((c) => (
            <li key={c.enrollmentId}>
              <form action={action}>
                <input type="hidden" name="enrollmentId" value={c.enrollmentId} />
                <input type="hidden" name="returnTo" value={pathname} />
                <button
                  type="submit"
                  aria-current={c.isCurrent ? "true" : undefined}
                  className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm ${
                    c.isCurrent
                      ? "bg-brand-soft font-semibold text-brand-strong"
                      : "text-ink hover:bg-surface-muted"
                  }`}
                >
                  <span>{c.label}</span>
                  {c.isCurrent ? <Icon name="check" className="h-4 w-4" label="Current" /> : null}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <div className="mt-2 border-t border-line pt-2">
          <Link
            href="/settings/exams"
            className="flex min-h-10 items-center rounded-lg px-2 text-sm font-medium text-brand hover:bg-surface-muted"
          >
            Manage exams
          </Link>
        </div>
      </div>
    </details>
  );
}
