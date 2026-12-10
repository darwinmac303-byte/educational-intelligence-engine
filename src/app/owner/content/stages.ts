/**
 * The question workflow states (public.workflow_state) grouped into the four
 * stages the console shows. Every state belongs to exactly one stage; a unit
 * test checks the grouping is complete. Nothing moves a question between
 * stages from here: publication stays in the review pipeline.
 */
export const STAGES = [
  {
    key: "draft",
    label: "Draft",
    states: [
      "draft",
      "submitted",
      "validating",
      "validation_failed",
      "changes_requested",
      "reopened",
    ],
  },
  { key: "review", label: "Pending review", states: ["in_review", "reviewed"] },
  { key: "approved", label: "Approved", states: ["approved"] },
  { key: "published", label: "Published", states: ["published"] },
  { key: "closed", label: "Retired or rejected", states: ["retired", "rejected"] },
] as const;

export type StageKey = (typeof STAGES)[number]["key"];

export function stageOf(state: string): StageKey | null {
  return STAGES.find((s) => (s.states as readonly string[]).includes(state))?.key ?? null;
}
