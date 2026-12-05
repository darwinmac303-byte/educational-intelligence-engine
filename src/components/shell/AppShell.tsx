import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { NavGroup } from "./nav";
import { SideNav } from "./SideNav";

/**
 * Application shell shared by the student app and the admin control centre
 * (PLATFORM_ARCHITECTURE §2.4). Same structure and components; the admin
 * uses the dark sidebar so staff always know which surface they are in.
 * Below the lg breakpoint the navigation collapses into a native <details>
 * menu, which works without JavaScript and with the keyboard.
 */
export function AppShell({
  surface,
  homeHref,
  groups,
  navLabel,
  user,
  footer,
  children,
}: {
  surface: "student" | "admin";
  homeHref: string;
  groups: readonly NavGroup[];
  navLabel: string;
  user: { name: string; detail?: string } | null;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dark = surface === "admin";
  const brand = (
    <Link href={homeHref} className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white"
      >
        E
      </span>
      <span className={`text-base font-semibold ${dark ? "text-nav-ink" : "text-ink"}`}>
        EIE
        {dark ? <span className="ml-1.5 font-normal text-nav-muted">Control centre</span> : null}
      </span>
    </Link>
  );
  const account = user ? (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        <span className={`truncate text-sm font-medium ${dark ? "text-nav-ink" : "text-ink"}`}>
          {user.name}
        </span>
        {user.detail ? (
          <span className={`text-xs ${dark ? "text-nav-muted" : "text-ink-muted"}`}>
            {user.detail}
          </span>
        ) : null}
      </div>
      {footer}
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className={`min-h-10 w-full rounded-lg px-3 text-left text-sm font-medium ${dark ? "text-nav-muted hover:bg-nav-raised hover:text-nav-ink" : "text-ink-muted hover:bg-surface-muted hover:text-ink"}`}
        >
          Sign out
        </button>
      </form>
    </div>
  ) : null;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[264px_1fr]">
      <aside
        className={`hidden lg:block lg:border-r ${dark ? "surface-dark border-nav-raised bg-nav-bg" : "border-line bg-surface"}`}
      >
        <div className="sticky top-0 flex h-screen flex-col gap-6 overflow-y-auto px-4 py-6">
          <div className="px-2">{brand}</div>
          <div className="flex-1">
            <SideNav groups={groups} tone={dark ? "dark" : "light"} label={navLabel} />
          </div>
          {account ? (
            <div className={`border-t px-2 pt-4 ${dark ? "border-nav-raised" : "border-line"}`}>
              {account}
            </div>
          ) : null}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <div
          className={`relative flex min-h-14 items-center justify-between border-b px-4 lg:hidden ${dark ? "surface-dark border-nav-raised bg-nav-bg" : "border-line bg-surface"}`}
        >
          {brand}
          <details className="group">
            <summary
              className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium [&::-webkit-details-marker]:hidden ${dark ? "text-nav-ink" : "text-ink"}`}
            >
              <Icon name="menu" />
              Menu
            </summary>
            <div
              className={`absolute inset-x-0 top-full z-30 flex max-h-[80vh] flex-col gap-6 overflow-y-auto border-b px-3 pt-3 pb-5 shadow-lg ${dark ? "border-nav-raised bg-nav-bg" : "border-line bg-surface"}`}
            >
              <SideNav
                groups={groups}
                tone={dark ? "dark" : "light"}
                label={`${navLabel} (menu)`}
              />
              {account ? (
                <div className={`border-t px-2 pt-4 ${dark ? "border-nav-raised" : "border-line"}`}>
                  {account}
                </div>
              ) : null}
            </div>
          </details>
        </div>

        <main
          id="main"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
