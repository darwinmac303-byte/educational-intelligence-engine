"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Narrow-screen navigation. A native <details> (works without JavaScript),
 * closed again after navigation and on Escape, with focus returned to the
 * toggle.
 */
export function MobileMenu({ dark, children }: { dark: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key === "Escape" && el?.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <details ref={ref}>
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium [&::-webkit-details-marker]:hidden ${dark ? "text-nav-ink" : "text-ink"}`}
      >
        <Icon name="menu" />
        Menu
      </summary>
      <div
        className={`absolute inset-x-0 top-full z-30 flex max-h-[80vh] flex-col gap-6 overflow-y-auto border-b px-3 pt-3 pb-5 shadow-lg ${dark ? "border-nav-raised bg-nav-bg" : "border-line bg-surface"}`}
      >
        {children}
      </div>
    </details>
  );
}
