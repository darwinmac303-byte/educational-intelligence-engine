/**
 * Role → permission mapping for the admin control centre (ADR-034, Proposed;
 * docs/architecture/PLATFORM_ARCHITECTURE.md §3.2). Pages and services check
 * permissions, never roles.
 *
 * The database holds the same mapping in private.role_permissions()
 * (supabase/migrations/20261205100100_admin_access.sql) and enforces it in
 * RLS and security-definer functions; permissions.test.ts checks that the
 * two are identical. This module is pure so it can be used in tests and
 * shared by server code; it grants nothing on its own.
 */
export const PERMISSIONS = [
  "admin.access",
  "overview.read",
  "audit.read",
  "students.read_summary",
  "students.read_detail",
  "students.manage_access",
  "curriculum.manage",
  "knowledge.read",
  "uploads.create",
  "uploads.classify",
  "uploads.review",
  "rights.manage",
  "questions.edit",
  "questions.review",
  "questions.publish",
  "exams.read",
  "exams.configure",
  "engine.read",
  "settings.manage",
  "roles.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = [
  "student",
  "contributor",
  "reviewer",
  "senior_reviewer",
  "rights_manager",
  "content_admin",
  "support",
  "analyst",
  "super_admin",
] as const;

export type Role = (typeof ROLES)[number];

const REVIEWER: readonly Permission[] = [
  "admin.access",
  "knowledge.read",
  "exams.read",
  "engine.read",
  "questions.review",
  "uploads.review",
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  student: [],
  contributor: ["admin.access", "knowledge.read", "exams.read", "questions.edit", "uploads.create"],
  reviewer: REVIEWER,
  senior_reviewer: REVIEWER,
  rights_manager: [
    "admin.access",
    "knowledge.read",
    "exams.read",
    "audit.read",
    "rights.manage",
    "uploads.classify",
  ],
  content_admin: [
    "admin.access",
    "overview.read",
    "knowledge.read",
    "exams.read",
    "engine.read",
    "audit.read",
    "curriculum.manage",
    "questions.edit",
    "questions.publish",
    "uploads.create",
    "uploads.classify",
  ],
  support: [
    "admin.access",
    "students.read_summary",
    "students.read_detail",
    "students.manage_access",
  ],
  analyst: [
    "admin.access",
    "overview.read",
    "knowledge.read",
    "exams.read",
    "engine.read",
    "students.read_summary",
  ],
  super_admin: PERMISSIONS,
};

export function permissionsFor(roles: readonly Role[]): ReadonlySet<Permission> {
  return new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r]));
}

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}
