"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SETTINGS_SECTIONS } from "./settings-nav";

/** Section links: a scrolling row on phones, a list beside the page on wide screens. */
export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Settings sections"
      className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0"
    >
      <ul className="flex gap-2 lg:flex-col lg:gap-1">
        {SETTINGS_SECTIONS.map((s) => {
          const active = pathname === s.href;
          return (
            <li key={s.href} className="shrink-0">
              <Link
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap lg:rounded-lg lg:border-0 lg:px-3 ${
                  active
                    ? "border-brand bg-brand-soft text-brand-strong"
                    : "border-line-strong text-ink-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
