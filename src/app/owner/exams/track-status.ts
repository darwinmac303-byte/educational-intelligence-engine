import type { BadgeTone } from "@/components/ui/Badge";
import type { TrackStatus } from "@/server/admin";

/** How each track status (ADR-033) is shown in the control centre. */
export const TRACK_STATUS_TEXT: Record<
  TrackStatus,
  { tone: BadgeTone; label: string; note: string }
> = {
  planned: { tone: "neutral", label: "Planned", note: "Hidden from everyone but staff." },
  internal: {
    tone: "warning",
    label: "Internal",
    note: "Staff and synthetic accounts only. No real student sees it.",
  },
  beta: {
    tone: "brand",
    label: "Beta",
    note: "Staff and synthetic accounts (no invited testers yet).",
  },
  active: { tone: "success", label: "Active", note: "Offered to every student." },
  retired: { tone: "neutral", label: "Retired", note: "Closed to everyone but staff." },
};
