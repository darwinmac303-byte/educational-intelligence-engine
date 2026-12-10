import Link from "next/link";
import type { ReactNode } from "react";
import { MobileMenu } from "@/components/shell/MobileMenu";
import type { NavGroup } from "@/components/shell/nav";
import { SideNav } from "@/components/shell/SideNav";

/**
 * The owner/admin console frame. Deliberately not the student shell: its
 * own dark sidebar and brand, a top bar that always shows which environment
 * and data class this is, and no student navigation. Below the lg
 * breakpoint the navigation collapses into a native <details> menu (works
 * without JavaScript and with the keyboard).
 */
export function OwnerShell({
  groups,
  user,
  environment,
  children,
}: {
  groups: readonly NavGroup[];
  user: { name: string; roleLabel: string; isOwner: boolean };
  environment: string;
  children: ReactNode;
}) {
  const brand = (
    <Link href="/owner" className="flex items-center gap-2.5" aria-label="EIE Console home">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-md bg-nav-ink text-sm font-bold text-nav-bg"
      >
        E
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold text-nav-ink">EIE Console</span>
        <span className="text-[11px] text-nav-muted">Administration</span>
      </span>
    </Link>
  );
  const account = (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-nav-raised text-sm font-semibold text-nav-ink"
        >
          {user.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium text-nav-ink">{user.name}</span>
          <span className="truncate text-xs text-nav-muted">{user.roleLabel}</span>
        </span>
      </div>
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="min-h-10 w-full rounded-md px-3 text-left text-sm font-medium text-nav-muted hover:bg-nav-raised hover:text-nav-ink"
        >
          Sign out
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="surface-dark hidden border-r border-nav-raised bg-nav-bg lg:block">
        <div className="sticky top-0 flex h-screen flex-col gap-6 overflow-y-auto px-3 py-5">
          <div className="px-2">{brand}</div>
          <div className="flex-1">
            <SideNav groups={groups} tone="dark" label="Owner console" />
          </div>
          <div className="border-t border-nav-raised px-2 pt-4">{account}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="surface-dark relative flex min-h-14 items-center justify-between border-b border-nav-raised bg-nav-bg px-4 lg:hidden">
          {brand}
          <MobileMenu dark>
            <SideNav groups={groups} tone="dark" label="Owner console (menu)" />
            <div className="border-t border-nav-raised px-2 pt-4">{account}</div>
          </MobileMenu>
        </div>

        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2 sm:px-6 lg:px-10">
          <p className="flex items-center gap-2 text-xs text-ink-muted">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warning" />
            <span>{environment}</span>
          </p>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-full bg-surface-muted px-2.5 py-1 font-semibold text-ink-muted">
              {user.isOwner ? "Owner access" : "Admin access"}
            </span>
            <Link href="/dashboard" className="font-medium text-brand hover:underline">
              Student app
            </Link>
          </div>
        </div>

        <main
          id="main"
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
