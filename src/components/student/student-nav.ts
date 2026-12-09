import type { NavItem } from "@/components/shell/nav";

/**
 * Student navigation (STUDENT_INFORMATION_ARCHITECTURE.md §2): five primary
 * destinations (left rail on desktop, bottom tabs on mobile) and the
 * secondary ones.
 */
export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: "/learn", label: "Learn", icon: "book" },
  { href: "/practice", label: "Practice", icon: "target" },
  { href: "/tests", label: "Tests", icon: "exam" },
  { href: "/progress", label: "Progress", icon: "chart" },
];

export const SECONDARY_NAV: readonly NavItem[] = [
  { href: "/revise", label: "Revise", icon: "refresh" },
  { href: "/history", label: "History", icon: "clock" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

/** Pages shown without navigation: the question runners and onboarding. */
export function isFocusPath(pathname: string): boolean {
  return /^\/attempts\/[^/]+\/?$/.test(pathname) || pathname.startsWith("/onboarding");
}
