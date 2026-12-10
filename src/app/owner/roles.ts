import type { Role } from "@/server/authz/permissions";

/** People-facing names and one-line scopes of each role. */
export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Owner",
  content_admin: "Content admin",
  rights_manager: "Rights manager",
  senior_reviewer: "Senior reviewer",
  reviewer: "Reviewer",
  contributor: "Contributor",
  support: "Support",
  analyst: "Analyst",
  student: "Student",
};

export const ROLE_SCOPES: Record<Role, string> = {
  super_admin: "Complete platform control. Provisioned outside the app only.",
  content_admin: "Curriculum, questions, uploads and content status; no student records.",
  rights_manager: "Licences and rights classification of uploaded material.",
  senior_reviewer: "Reviews questions and uploaded material.",
  reviewer: "Reviews questions and uploaded material.",
  contributor: "Drafts questions and uploads material for review.",
  support: "Student accounts: search, open, suspend and reactivate.",
  analyst: "Aggregate figures and engine evaluation; never individual students.",
  student: "Student app only.",
};
