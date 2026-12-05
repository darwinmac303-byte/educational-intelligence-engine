import type { IconName } from "@/components/ui/Icon";

export type NavItem = {
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
  /**
   * Shown but not linked: a planned module (with its milestone) or one
   * blocked by a pending decision (with the reason). Never hidden, so the
   * owner can see what is waiting and why.
   */
  readonly unavailable?: { readonly kind: "planned" | "blocked"; readonly note: string };
  /** Exact match only (for section roots such as /admin). */
  readonly exact?: boolean;
};

export type NavGroup = { readonly label?: string; readonly items: readonly NavItem[] };

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
