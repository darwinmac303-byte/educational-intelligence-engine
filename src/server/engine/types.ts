/**
 * Engine contract types. These are the only shapes the platform and the
 * engine exchange (docs/AI_ARCHITECTURE.md §2; owner directive 2026-12-02:
 * the platform talks to the engine only through defined interfaces).
 */
import type { Tolerance } from "./numeric.ts";

export type QuestionType =
  | "mcq_single"
  | "mcq_multi"
  | "numerical"
  | "integer"
  | "expression"
  | "assertion_reason"
  | "subjective";

/** A machine-checkable answer key. */
export type AnswerKey =
  | { readonly type: "mcq_single"; readonly correct: string }
  | { readonly type: "mcq_multi"; readonly correct: readonly string[] }
  | {
      readonly type: "numerical";
      readonly value: number;
      readonly tolerance?: Tolerance;
      readonly unit?: string;
    }
  | { readonly type: "integer"; readonly value: number }
  | {
      readonly type: "expression";
      readonly expr: string;
      readonly domains?: Readonly<Record<string, readonly [number, number]>>;
    };

/** One step of a reference solution: a named quantity and how it is computed. */
export type SolutionStep = {
  readonly name: string;
  readonly expr: string;
  readonly unit?: string;
  readonly explanation?: string;
};

/**
 * A reference solution the engine can execute: given parameters, steps in
 * order, and the step whose value is the answer. For MCQs, `options`
 * gives each option's numeric value so the engine can find the correct one.
 */
export type ReferenceSolution = {
  readonly parameters: Readonly<Record<string, number>>;
  readonly steps: readonly SolutionStep[];
  readonly answer: string;
  readonly optionValues?: Readonly<Record<string, number>>;
  readonly tolerance?: Tolerance;
};

export type CandidateAnswer =
  | { readonly type: "choice"; readonly selected: readonly string[] }
  | { readonly type: "text"; readonly text: string };

export type VerificationStatus = "correct" | "incorrect" | "unparseable" | "not_checkable";

export type Verification = {
  readonly status: VerificationStatus;
  /** How the decision was made, for audit and explanations. */
  readonly method:
    | "choice_match"
    | "numeric"
    | "numeric_with_units"
    | "integer_rounding"
    | "symbolic"
    | "none";
  readonly detail?: string;
};

export type SolveConfidence = "verified" | "consistent_with_key" | "unverified" | "key_mismatch";

export type SolveResult = {
  readonly confidence: SolveConfidence;
  readonly answer: CandidateAnswer | null;
  readonly steps: readonly {
    readonly name: string;
    readonly value: number;
    readonly unit?: string;
    readonly explanation?: string;
  }[];
  readonly source: "reference_solution" | "provider" | "none";
  readonly detail?: string;
};
