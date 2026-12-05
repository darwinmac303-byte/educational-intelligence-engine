import type { BadgeTone } from "@/components/ui/Badge";

/** Display text for question-bank values (PF-5). */
export const ORIGIN_LABEL: Record<string, string> = {
  official_exam: "Official exam",
  licensed: "Licensed",
  owner_authored: "Owner-authored",
  ai_generated: "AI-generated",
  synthetic_fixture: "Synthetic fixture",
};

export const STATE_TONE: Record<string, BadgeTone> = {
  draft: "neutral",
  submitted: "brand",
  validating: "brand",
  validation_failed: "danger",
  in_review: "warning",
  changes_requested: "warning",
  reviewed: "brand",
  approved: "success",
  published: "success",
  reopened: "warning",
  retired: "neutral",
  rejected: "danger",
};
