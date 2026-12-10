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
 * Owner-console navigation. An item is shown only to staff holding its
 * permission; a module not built yet is shown as planned, never hidden from
 * those who could use it. Pages check the same permission again, and so does
 * the database.
 */
const ADMIN_NAV: readonly { label?: string; items: readonly AdminNavItem[] }[] = [
  {
    items: [
      { href: "/owner", label: "Overview", icon: "home", exact: true, permission: "admin.access" },
    ],
  },
  {
    label: "People",
    items: [
      {
        href: "/owner/students",
        label: "Students",
        icon: "users",
        permission: "students.read_detail",
      },
      {
        href: "/owner/admins",
        label: "Administrators",
        icon: "shield",
        permission: "roles.manage",
      },
    ],
  },
  {
    label: "Curriculum & content",
    items: [
      {
        href: "/owner/curriculum",
        label: "Curriculum",
        icon: "book",
        permission: "curriculum.manage",
      },
      {
        href: "/owner/content",
        label: "Content status",
        icon: "grid",
        permission: "knowledge.read",
      },
      {
        href: "/owner/questions",
        label: "Question bank",
        icon: "list",
        permission: "questions.review",
        orPermissions: ["questions.publish"],
      },
      {
        href: "/owner/library",
        label: "Library",
        icon: "upload",
        permission: "uploads.create",
        orPermissions: ["uploads.classify", "uploads.review", "rights.manage"],
      },
      {
        href: "/owner/knowledge",
        label: "Knowledge Layer",
        icon: "layers",
        permission: "knowledge.read",
      },
      {
        href: "/owner/review",
        label: "Review queue",
        icon: "check",
        permission: "questions.review",
        unavailable: planned("PF-5"),
      },
      {
        href: "/owner/sources",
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
        href: "/owner/exams",
        label: "Examinations",
        icon: "exam",
        permission: "exams.read",
      },
      {
        href: "/owner/engine",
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
        href: "/owner/settings",
        label: "Settings",
        icon: "settings",
        permission: "settings.manage",
      },
      {
        href: "/owner/audit",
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
