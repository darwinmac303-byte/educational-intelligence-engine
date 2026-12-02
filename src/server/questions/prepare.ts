import { createHash } from "node:crypto";
import { estimateDifficulty } from "../engine/difficulty.ts";
import { solveWithReference } from "../engine/solve.ts";
import type { SolveConfidence } from "../engine/types.ts";
import type { QuestionInput } from "./schemas.ts";

/**
 * Pure intake checks, shared by the ingestion service and the fixture seed
 * builder: structural consistency, content hash, verification of the key
 * by computation, and a heuristic difficulty.
 */
export type PreparedQuestion = {
  readonly input: QuestionInput;
  readonly contentHash: string;
  readonly verification: Exclude<SolveConfidence, "key_mismatch">;
  readonly verificationDetail: string;
  readonly difficulty: { readonly level: number; readonly reasons: readonly string[] };
};

export type PrepareIssue = { readonly code: string; readonly message: string };

export function normaliseText(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** sha256 of the normalised stem and options: identical questions collide. */
export function contentHash(stem: string, options?: Readonly<Record<string, string>>): string {
  const opts = Object.entries(options ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${normaliseText(v)}`)
    .join("\n");
  return createHash("sha256")
    .update(`${normaliseText(stem)}\n--\n${opts}`)
    .digest("hex");
}

const KEY_TYPE_FOR: Record<QuestionInput["type"], QuestionInput["key"]["type"][]> = {
  mcq_single: ["mcq_single"],
  mcq_multi: ["mcq_multi"],
  assertion_reason: ["mcq_single"],
  numerical: ["numerical"],
  integer: ["integer"],
  subjective: [],
};

export function prepareQuestion(
  input: QuestionInput,
): { ok: true; value: PreparedQuestion } | { ok: false; issues: PrepareIssue[] } {
  const issues: PrepareIssue[] = [];
  if (!KEY_TYPE_FOR[input.type].includes(input.key.type)) {
    issues.push({
      code: "key_type",
      message: `A ${input.type} question cannot have a ${input.key.type} key.`,
    });
  }
  const labels = Object.keys(input.options ?? {});
  const isChoice =
    input.type === "mcq_single" || input.type === "mcq_multi" || input.type === "assertion_reason";
  if (isChoice && labels.length < 2)
    issues.push({ code: "options", message: "Choice questions need at least two options." });
  if (!isChoice && labels.length > 0)
    issues.push({ code: "options", message: "Only choice questions have options." });
  if (input.key.type === "mcq_single" || input.key.type === "mcq_multi") {
    const correct = input.key.type === "mcq_single" ? [input.key.correct] : input.key.correct;
    for (const c of correct)
      if (!labels.includes(c))
        issues.push({
          code: "key_option",
          message: `The key names option ${c}, which does not exist.`,
        });
  }
  if (input.solution?.optionValues) {
    for (const l of Object.keys(input.solution.optionValues)) {
      if (!labels.includes(l))
        issues.push({
          code: "solution_option",
          message: `The solution values option ${l}, which does not exist.`,
        });
    }
  }
  if (issues.length > 0) return { ok: false, issues };

  let verification: PreparedQuestion["verification"] = "unverified";
  let verificationDetail = "No executable reference solution; a reviewer must check the key.";
  if (input.solution) {
    const result = solveWithReference(input.solution, input.key);
    if (result.confidence === "key_mismatch") {
      return {
        ok: false,
        issues: [
          {
            code: "key_mismatch",
            message: result.detail ?? "The key disagrees with the computed solution.",
          },
        ],
      };
    }
    if (result.confidence === "unverified") {
      return {
        ok: false,
        issues: [
          {
            code: "solution_error",
            message: result.detail ?? "The reference solution could not be executed.",
          },
        ],
      };
    }
    verification = result.confidence;
    verificationDetail = "Key recomputed from the reference solution by the engine.";
  }

  const difficulty = estimateDifficulty({
    type: input.type,
    stem: input.stem,
    solution: input.solution ?? null,
  });
  return {
    ok: true,
    value: {
      input,
      contentHash: contentHash(input.stem, input.options),
      verification,
      verificationDetail,
      difficulty,
    },
  };
}
