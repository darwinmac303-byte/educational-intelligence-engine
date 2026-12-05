"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { isActive, type NavGroup } from "./nav";

/** Sidebar navigation; marks the current page with aria-current. */
export function SideNav({
  groups,
  tone,
  label,
}: {
  groups: readonly NavGroup[];
  tone: "dark" | "light";
  label: string;
}) {
  const pathname = usePathname();
  const dark = tone === "dark";
  return (
    <nav aria-label={label} className="flex flex-col gap-5">
      {groups.map((group, gi) => (
        <div key={group.label ?? gi} className="flex flex-col gap-1">
          {group.label ? (
            <p
              className={`px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase ${dark ? "text-nav-muted" : "text-ink-muted"}`}
            >
              {group.label}
            </p>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              if (item.unavailable) {
                return (
                  <li key={item.href}>
                    <span
                      aria-disabled="true"
                      title={item.unavailable.note}
                      className={`flex min-h-9 items-center gap-3 rounded-lg px-3 text-sm ${dark ? "text-nav-muted" : "text-ink-muted"}`}
                    >
                      <Icon name={item.icon} className="h-[18px] w-[18px] opacity-70" />
                      <span className="flex-1">{item.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${dark ? "bg-nav-raised text-nav-muted" : "bg-surface-muted text-ink-muted"}`}
                      >
                        {item.unavailable.kind === "blocked" ? "Blocked" : "Soon"}
                      </span>
                      <span className="sr-only">: {item.unavailable.note}</span>
                    </span>
                  </li>
                );
              }
              const active = isActive(pathname, item);
              const base = "flex min-h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium";
              const colours = dark
                ? active
                  ? "bg-nav-raised text-nav-ink"
                  : "text-nav-muted hover:bg-nav-raised hover:text-nav-ink"
                : active
                  ? "bg-brand-soft text-brand-strong"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink";
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`${base} ${colours}`}
                  >
                    <Icon name={item.icon} className="h-[18px] w-[18px]" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
