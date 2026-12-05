import type { NavGroup, NavItem } from "@/components/shell/nav";
import type { Permission } from "@/server/authz";

type AdminNavItem = NavItem & {
  readonly permission: Permission;
  /** Also shown to holders of any of these. */
  readonly orPermissions?: readonly Permission[];
};

const planned = (milestone: string) => ({
  kind: "planned" as const,
  note: `Planned in milestone ${milestone}`,
});

/**
 * Control-centre navigation (PLATFORM_ARCHITECTURE §2.2). An item is shown
 * only to staff holding its permission; a module not built yet is shown as
 * planned, never hidden from those who could use it.
 */
const ADMIN_NAV: readonly { label?: string; items: readonly AdminNavItem[] }[] = [
  {
    items: [
      { href: "/admin", label: "Overview", icon: "home", exact: true, permission: "admin.access" },
    ],
  },
  {
    label: "Knowledge",
    items: [
      {
        href: "/admin/library",
        label: "Library",
        icon: "upload",
        permission: "uploads.create",
        orPermissions: ["uploads.classify", "uploads.review", "rights.manage"],
      },
      {
        href: "/admin/curriculum",
        label: "Curriculum",
        icon: "book",
        permission: "curriculum.manage",
        unavailable: planned("PF-6"),
      },
      {
        href: "/admin/knowledge",
        label: "Knowledge Layer",
        icon: "layers",
        permission: "knowledge.read",
      },
      {
        href: "/admin/sources",
        label: "Sources & licences",
        icon: "file",
        permission: "rights.manage",
        unavailable: planned("PF-4"),
      },
    ],
  },
  {
    label: "Assessment",
    items: [
      {
        href: "/admin/questions",
        label: "Question bank",
        icon: "list",
        permission: "questions.edit",
        orPermissions: ["questions.review", "questions.publish"],
      },
      {
        href: "/admin/review",
        label: "Review queue",
        icon: "shield",
        permission: "questions.review",
        unavailable: planned("PF-5"),
      },
      {
        href: "/admin/exams",
        label: "Examinations",
        icon: "exam",
        permission: "exams.read",
      },
    ],
  },
  {
    label: "People",
    items: [
      {
        href: "/admin/students",
        label: "Students",
        icon: "users",
        permission: "students.read_summary",
        unavailable: planned("PF-9"),
      },
    ],
  },
  {
    label: "Intelligence",
    items: [
      {
        href: "/admin/engine",
        label: "Engine",
        icon: "cpu",
        permission: "engine.read",
      },
    ],
  },
  {
    label: "Platform",
    items: [
      {
        href: "/admin/settings",
        label: "Configuration",
        icon: "settings",
        permission: "settings.manage",
        unavailable: planned("PF-8"),
      },
      {
        href: "/admin/audit",
        label: "Audit log",
        icon: "database",
        permission: "audit.read",
      },
    ],
  },
];

export function adminNavFor(permissions: ReadonlySet<Permission>): NavGroup[] {
  return ADMIN_NAV.map((g) => ({
    label: g.label,
    items: g.items.filter(
      (i) =>
        permissions.has(i.permission) || (i.orPermissions ?? []).some((p) => permissions.has(p)),
    ),
  })).filter((g) => g.items.length > 0);
}

export const ADMIN_MODULES = ADMIN_NAV.flatMap((g) => g.items);
