/**
 * Honest content labels (CLAUDE.md §5.5, FINAL_IMPLEMENTATION_PLAN §7). A
 * question is described by where it came from and how far it has gone in
 * review. Nothing here ever says "verified": no item has passed the release
 * gates, and engine output is not shown to students as verified.
 */

export type ContentLabel = {
  readonly text: string;
  readonly detail: string;
  readonly tone: "neutral" | "warning";
};

export function questionLabel(origin: string | null, workflowState: string | null): ContentLabel {
  if (origin === "synthetic_fixture")
    return {
      text: "Synthetic item · not reviewed",
      detail:
        "A development item written to test the platform. It is not an official exam question and has not been reviewed by subject experts.",
      tone: "warning",
    };
  if (origin === "ai_generated" && workflowState !== "published")
    return {
      text: "AI-drafted · not reviewed",
      detail: "Drafted with AI help and not yet approved by two human reviewers.",
      tone: "warning",
    };
  if (workflowState === "published")
    return {
      text: origin === "ai_generated" ? "AI-drafted · human reviewed" : "Reviewed",
      detail:
        "Published through the content pipeline. EIE practice questions are not official exam questions.",
      tone: "neutral",
    };
  return {
    text: "Not reviewed",
    detail: "This item has not completed review yet.",
    tone: "warning",
  };
}

export const EXPLANATION_LABEL = "Explanation not reviewed yet";
export const PRACTICE_FORMAT_LABEL = "EIE practice format";
export const PRACTICE_FORMAT_DETAIL =
  "This test uses the EIE practice format. It is not an official exam pattern and its marking may differ from the real exam.";
export const DRAFT_SYLLABUS_LABEL = "Draft syllabus";
