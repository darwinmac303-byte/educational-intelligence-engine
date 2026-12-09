"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isFocusPath } from "./student-nav";

/**
 * Chooses between the full student layout and focus mode. Focus mode (the
 * question runners and onboarding) hides all navigation so nothing competes
 * with the question; each focus page carries its own exit.
 */
export function StudentFrame({
  rail,
  topBar,
  tabs,
  children,
}: {
  rail: ReactNode;
  topBar: ReactNode;
  tabs: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  if (isFocusPath(pathname)) {
    return (
      <main id="main" className="min-h-screen">
        {children}
      </main>
    );
  }
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      {rail}
      <div className="flex min-w-0 flex-col">
        {topBar}
        <main
          id="main"
          className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12"
        >
          {children}
        </main>
      </div>
      {tabs}
    </div>
  );
}
