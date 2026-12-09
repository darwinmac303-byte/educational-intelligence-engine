import type { Metadata } from "next";
import Link from "next/link";
import { SETTINGS_SECTIONS } from "@/components/student/settings-nav";

export const metadata: Metadata = { title: "Settings" };

/** S-26: the settings index (the section list is also beside every settings page). */
export default function SettingsIndex() {
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Settings
      </h1>
      <ul className="grid gap-3 md:grid-cols-2">
        {SETTINGS_SECTIONS.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="flex h-full flex-col gap-1 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
            >
              <span className="font-semibold text-ink">{s.label}</span>
              <span className="text-sm text-ink-muted">{s.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
