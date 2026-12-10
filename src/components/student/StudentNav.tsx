"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, type NavItem } from "@/components/shell/nav";
import { Icon } from "@/components/ui/Icon";

function NavList({ items, pathname }: { items: readonly NavItem[]; pathname: string }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                active
                  ? "bg-brand-soft text-brand-strong"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Icon name={item.icon} className="h-[18px] w-[18px]" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Left-rail navigation (desktop) and the mobile "More" menu. */
export function StudentNav({
  primary,
  secondary,
  label,
}: {
  primary?: readonly NavItem[];
  secondary: readonly NavItem[];
  label: string;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex flex-col gap-5">
      {primary ? <NavList items={primary} pathname={pathname} /> : null}
      <div className="flex flex-col gap-1">
        {primary ? (
          <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
            More
          </p>
        ) : null}
        <NavList items={secondary} pathname={pathname} />
      </div>
    </nav>
  );
}

/** Bottom tab bar on small screens: the five primary destinations. */
export function BottomTabs({ items }: { items: readonly NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Student"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {items.map((item) => {
          const active = isActive(pathname, item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  active ? "text-brand" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Icon name={item.icon} className="h-5 w-5" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
