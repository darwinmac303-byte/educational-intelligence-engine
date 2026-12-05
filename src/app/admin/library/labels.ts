import type { BadgeTone } from "@/components/ui/Badge";

/** Display text for intake values (PF-4). */
export const PROVENANCE_LABEL: Record<string, string> = {
  official: "Official",
  third_party_verified: "Verified third-party",
  third_party_unverified: "Unverified third-party",
  owner_supplied_pending: "Owner-supplied, awaiting review",
};

export const STATUS_TEXT: Record<string, { label: string; tone: BadgeTone }> = {
  uploaded: { label: "Uploaded", tone: "neutral" },
  awaiting_rights: { label: "Awaiting rights", tone: "warning" },
  rights_recorded: { label: "Rights recorded", tone: "brand" },
  extracted: { label: "Extracted", tone: "brand" },
  in_review: { label: "In review", tone: "warning" },
  reviewed: { label: "Reviewed", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const CURRICULUM_KIND_LABEL: Record<string, string> = {
  cbse_requirement: "CBSE curriculum requirement",
  ncert_material: "NCERT material",
  iit_foundation: "IIT Foundation programme",
  exam_document: "Exam document (bulletin, paper, key)",
  coaching_material: "Coaching institute material",
  other: "Other",
};

export const formatBytes = (n: number) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : n >= 1024
      ? `${Math.round(n / 1024)} KB`
      : `${n} B`;

export const RUN_STATUS_LABEL: Record<string, string> = {
  extracted: "Extracted",
  needs_ocr: "Needs OCR",
  failed: "Failed",
  pending: "Pending",
};

export const SEGMENT_KIND_LABEL: Record<string, string> = {
  chapter_heading: "Chapter heading",
  section_heading: "Section heading",
  text: "Text",
  question: "Question",
  solution: "Solution",
  answer_key: "Answer key",
  formula: "Formula",
};
