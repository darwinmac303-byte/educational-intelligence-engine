import Link from "next/link";
import type { ReactNode } from "react";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface/90 backdrop-blur">
        <nav
          aria-label="Main"
          className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6"
        >
          <Link href="/" className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-on-strong"
            >
              E
            </span>
            <span className="text-base font-semibold text-ink">EIE</span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/curriculum"
              className="rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              Curriculum
            </Link>
            <Link
              href="/practice"
              className="rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              Practice
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-strong hover:bg-brand-strong"
            >
              Dashboard
            </Link>
          </div>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
      <footer className="border-t border-line bg-surface">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-ink-muted sm:px-6">
          EIE development build. Not open to the public; no real student data.
        </p>
      </footer>
    </div>
  );
}
