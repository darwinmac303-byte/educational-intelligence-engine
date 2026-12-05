import {
  COMPLEXITY_VERSION,
  COMPOSER_VERSION,
  INTEGRATED_CLASSIFIER_VERSION,
  SOLVER_VERSION,
  UNDERSTANDING_VERSION,
  VERIFIER_VERSION,
} from "@/server/engine";

/**
 * Release status of each engine capability, for the control centre
 * (docs/architecture/ENGINE_INTEGRATION.md §7). Versions come from the engine
 * itself; gates and status come from the documents and change only when a
 * human-reviewed evaluation is recorded and the owner decides. Development-set
 * figures are deliberately not shown here: they are regression checks, not
 * evidence (PHASE1_APPROVAL §2).
 */
export type GateStatus = "not_met" | "not_measured";

export type CapabilityStatus = {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly gate: string;
  readonly unlocks: string;
  readonly status: GateStatus;
  readonly humanReviewedEvidence: boolean;
  readonly waitsOn: readonly string[];
};

export const ENGINE_CAPABILITIES: readonly CapabilityStatus[] = [
  {
    id: "EIE-01",
    name: "Question understanding",
    version: UNDERSTANDING_VERSION,
    gate: "Format ≥ 98 %, quantity F1 ≥ 95 %",
    unlocks: "Parse used without human confirmation",
    status: "not_met",
    humanReviewedEvidence: false,
    waitsOn: ["EIE-01 conventions", "Independent reviewers"],
  },
  {
    id: "EIE-02",
    name: "Concept identification",
    version: INTEGRATED_CLASSIFIER_VERSION,
    gate: "Subject ≥ 95 %, chapter ≥ 85 %",
    unlocks: "Automatic chapter placement",
    status: "not_met",
    humanReviewedEvidence: false,
    waitsOn: ["Independent reviewers"],
  },
  {
    id: "EIE-03",
    name: "Solving",
    version: SOLVER_VERSION,
    gate: "Wrong among answered ≤ 1 %",
    unlocks: "Engine solution shown to students",
    status: "not_met",
    humanReviewedEvidence: false,
    waitsOn: ["Independent reviewers", "ADR-029 (calculus only)"],
  },
  {
    id: "EIE-04",
    name: "Verification",
    version: VERIFIER_VERSION,
    gate: "Catch ≥ 99 %, false alarms ≤ 2 %",
    unlocks: "“Verified” shown to students",
    status: "not_met",
    humanReviewedEvidence: false,
    waitsOn: ["ADR-032", "Independent reviewers"],
  },
  {
    id: "EIE-05",
    name: "Explanation",
    version: COMPOSER_VERSION,
    gate: "Faithfulness 100 %, acceptance ≥ 90 %",
    unlocks: "Explanation presented as authoritative",
    status: "not_met",
    humanReviewedEvidence: false,
    waitsOn: ["Independent reviewers"],
  },
  {
    id: "EIE-06",
    name: "Complexity profile",
    version: COMPLEXITY_VERSION,
    gate: "Spearman ≥ 0.6 against calibrated difficulty",
    unlocks: "Difficulty labels, adaptive selection",
    status: "not_measured",
    humanReviewedEvidence: false,
    waitsOn: ["Response data from real attempts", "Independent reviewers"],
  },
];
