/** Display a count the database may have suppressed (small group, or hidden to protect another cell). */
export function shownCount(n: number | null): string {
  return n === null ? "Hidden" : n.toLocaleString("en-IN");
}

/** Human labels for status words stored in the database. */
export function statusLabel(s: string): string {
  return s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const dateOnly = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/** A timestamp in India time, or a dash when there is none. */
export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTime.format(new Date(iso)) : "—";
}

export function formatDate(iso: string | null | undefined): string {
  return iso ? dateOnly.format(new Date(iso)) : "—";
}

type AuditLike = {
  readonly action: string;
  readonly entity: string;
  readonly entityId: string | null;
  readonly before: unknown;
  readonly after: unknown;
};

function field(v: unknown, key: string): string | undefined {
  if (v && typeof v === "object" && key in v) {
    const x = (v as Record<string, unknown>)[key];
    return typeof x === "string" || typeof x === "boolean" ? String(x) : undefined;
  }
  return undefined;
}

/** A plain-language line for an audit entry; falls back to the raw action. */
export function describeAudit(e: AuditLike): string {
  switch (e.action) {
    case "user_roles.insert":
      return `Role granted: ${statusLabel(field(e.after, "role") ?? "unknown")}`;
    case "user_roles.delete":
      return `Role revoked: ${statusLabel(field(e.before, "role") ?? "unknown")}`;
    case "students.viewed":
      return "Student record opened";
    case "students.status_changed":
      return field(e.after, "account_status") === "suspended"
        ? "Student account suspended"
        : "Student account reactivated";
    case "feature_flags.updated":
      return `Setting ${e.entityId ?? ""} turned ${field(e.after, "enabled") === "true" ? "on" : "off"}`;
    default:
      return `${statusLabel(e.entity)}: ${e.action.split(".").pop() ?? e.action}`;
  }
}
