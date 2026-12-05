/**
 * Owner decisions the platform waits on, with what each one blocks
 * (docs/architecture/PLATFORM_ARCHITECTURE.md §6.2). Kept in code so the
 * control centre and the document can be checked against each other; update
 * both when a decision is made.
 */
export type PendingDecision = {
  readonly id: string;
  readonly title: string;
  readonly blocks: string;
  readonly reference: string;
};

export const PENDING_DECISIONS: readonly PendingDecision[] = [
  {
    id: "ADR-033",
    title: "Exam configuration model",
    blocks: "Editing exam configurations and switching tracks on or off",
    reference: "docs/DECISIONS.md ADR-033",
  },
  {
    id: "SCOPE-CBSE-8-10",
    title: "CBSE classes 8–10 in scope",
    blocks: "Offering classes 8–10 to students (approved scope is 11–12)",
    reference: "docs/architecture/PLATFORM_ARCHITECTURE.md §6.2",
  },
  {
    id: "KL-LICENCE",
    title: "Knowledge Layer licence",
    blocks: "Promoting material into the Knowledge Layer; showing it to students",
    reference: "docs/decisions/KNOWLEDGE_LICENCE.md",
  },
  {
    id: "ADR-032",
    title: "Verification architecture",
    blocks: "Showing “verified” outside the internal reviewer view",
    reference: "docs/decisions/VERIFICATION_ARCHITECTURE.md",
  },
  {
    id: "EIE-01",
    title: "EIE-01 conventions (14 questions)",
    blocks: "Using the question parser without human confirmation",
    reference: "docs/decisions/EIE-01_CONVENTIONS.md",
  },
  {
    id: "G-2",
    title: "Hosted AI models",
    blocks: "AI tutor and any external model",
    reference: "docs/AI_DATA_GOVERNANCE.md",
  },
  {
    id: "ADR-029",
    title: "Symbolic algebra library",
    blocks: "Calculus coverage through an external library",
    reference: "docs/DECISIONS.md ADR-029",
  },
  {
    id: "REVIEWERS",
    title: "Independent reviewer appointments",
    blocks: "Every engine release gate; engine output for students",
    reference: "docs/PHASE1_APPROVAL.md §4",
  },
  {
    id: "REAL-USERS",
    title: "Real users and hosted environment",
    blocks: "Real student accounts, registration, deployment",
    reference: "docs/architecture/PLATFORM_ARCHITECTURE.md §6.2",
  },
];
