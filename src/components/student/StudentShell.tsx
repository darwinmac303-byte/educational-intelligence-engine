import Link from "next/link";
import type { ReactNode } from "react";
import { MobileMenu } from "@/components/shell/MobileMenu";
import type { NavItem } from "@/components/shell/nav";
import type { StudyContext } from "@/lib/student/contexts";
import { ContextSwitcher } from "./ContextSwitcher";
import { StudentFrame } from "./StudentFrame";
import { BottomTabs, StudentNav } from "./StudentNav";
import { PRIMARY_NAV, SECONDARY_NAV } from "./student-nav";

const STAFF_ITEM: NavItem = { href: "/admin", label: "Control centre", icon: "shield" };

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand font-serif text-base font-semibold text-on-strong"
      >
        E
      </span>
      <span className="text-base font-semibold text-ink">EIE</span>
    </Link>
  );
}

function SignOut() {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className="min-h-10 w-full rounded-lg px-3 text-left text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        Sign out
      </button>
    </form>
  );
}

/**
 * The student app shell (STUDENT_INFORMATION_ARCHITECTURE.md §2): left rail
 * on desktop, top bar with the study-context switcher, bottom tabs on
 * mobile, and focus mode for the runners. The theme is applied here only.
 */
export function StudentShell({
  name,
  contexts,
  isStaff,
  theme,
  switchAction,
  children,
}: {
  name: string | null;
  contexts: readonly StudyContext[];
  isStaff: boolean;
  theme: "light" | "dark" | "system";
  switchAction: (formData: FormData) => Promise<void>;
  children: ReactNode;
}) {
  const secondary = isStaff ? [...SECONDARY_NAV, STAFF_ITEM] : SECONDARY_NAV;
  const switcher = (
    <ContextSwitcher
      action={switchAction}
      contexts={contexts.map((c) => ({
        enrollmentId: c.enrollmentId,
        label: c.label,
        isCurrent: c.isCurrent,
        complete: c.complete,
      }))}
    />
  );
  const account = (
    <div className="flex flex-col gap-1 border-t border-line px-1 pt-4">
      <p className="truncate px-2 text-sm font-medium text-ink">{name ?? "Your account"}</p>
      <SignOut />
    </div>
  );

  const rail = (
    <aside className="no-print hidden border-r border-line bg-surface lg:block">
      <div className="sticky top-0 flex h-screen flex-col gap-6 overflow-y-auto px-3 py-5">
        <div className="px-2">
          <Brand />
        </div>
        <div className="flex-1">
          <StudentNav primary={PRIMARY_NAV} secondary={secondary} label="Student" />
        </div>
        {account}
      </div>
    </aside>
  );

  const topBar = (
    <header className="no-print sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
      <div className="relative mx-auto flex min-h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-3">
          <span className="lg:hidden">
            <Brand />
          </span>
          {switcher}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning sm:inline">
            Development build · synthetic data
          </span>
          <div className="lg:hidden">
            <MobileMenu dark={false}>
              <StudentNav secondary={secondary} label="More" />
              {account}
            </MobileMenu>
          </div>
        </div>
      </div>
    </header>
  );

  return (
    <div data-theme={theme} className="min-h-screen bg-canvas text-ink">
      <StudentFrame rail={rail} topBar={topBar} tabs={<BottomTabs items={PRIMARY_NAV} />}>
        {children}
      </StudentFrame>
    </div>
  );
}
