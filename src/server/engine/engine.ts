import {
  classify,
  type Classification,
  type ClassifyOptions,
  type SyllabusIndex,
} from "./classify.ts";
import { estimateDifficulty, type DifficultyEstimate } from "./difficulty.ts";
import { NullProvider, type ProviderQuestion, type SolverProvider } from "./provider.ts";
import { solveWithReference } from "./solve.ts";
import type {
  AnswerKey,
  CandidateAnswer,
  ReferenceSolution,
  SolveResult,
  Verification,
} from "./types.ts";
import { verifyAnswer } from "./verify.ts";

export type EngineQuestion = ProviderQuestion & {
  readonly key: AnswerKey | null;
  readonly solution: ReferenceSolution | null;
};

/**
 * The EIE facade the platform calls. Pure computation plus an injected
 * provider; it holds no database handle, so the platform and the engine
 * stay separable.
 */
export type Engine = {
  verify(key: AnswerKey, candidate: CandidateAnswer): Verification;
  solve(question: EngineQuestion): Promise<SolveResult>;
  classify(index: SyllabusIndex, text: string, opts?: ClassifyOptions): Classification;
  estimateDifficulty(
    question: Pick<EngineQuestion, "type" | "stem" | "solution">,
  ): DifficultyEstimate;
  readonly providerId: string;
};

export function createEngine(deps: { provider?: SolverProvider } = {}): Engine {
  const provider = deps.provider ?? new NullProvider();
  return {
    providerId: provider.id,
    verify: verifyAnswer,
    classify,
    estimateDifficulty: (q) =>
      estimateDifficulty({ type: q.type, stem: q.stem, solution: q.solution }),
    async solve(question) {
      // 1. A reference solution is computed, and the key checked against it.
      if (question.solution) return solveWithReference(question.solution, question.key);

      // 2. Otherwise ask the provider, then verify its answer by computation.
      const result = await provider.solve(question);
      if (result.status === "unavailable") {
        return {
          confidence: "unverified",
          answer: null,
          steps: [],
          source: "none",
          detail: result.reason,
        };
      }
      if (!question.key) {
        return {
          confidence: "unverified",
          answer: result.answer,
          steps: [],
          source: "provider",
          detail: "No key to check against.",
        };
      }
      const check = verifyAnswer(question.key, result.answer, { requireUnit: true });
      return {
        confidence:
          check.status === "correct"
            ? "consistent_with_key"
            : check.status === "incorrect"
              ? "key_mismatch"
              : "unverified",
        answer: result.answer,
        steps: [],
        source: "provider",
        detail: check.detail,
      };
    },
  };
}
