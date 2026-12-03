import { evaluateNode } from "./expr/evaluate.ts";
import { ExprError, parse } from "./expr/parser.ts";
import { withinTolerance } from "./numeric.ts";
import type { AnswerKey, CandidateAnswer, ReferenceSolution, SolveResult } from "./types.ts";
import { verifyAnswer } from "./verify.ts";

export class ReferenceSolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReferenceSolutionError";
  }
}

/**
 * Executes a reference solution step by step. Each step may use the
 * parameters and earlier steps only; there are no loops or side effects.
 */
export function runReferenceSolution(solution: ReferenceSolution): {
  value: number;
  steps: SolveResult["steps"];
} {
  const scope: Record<string, number> = { ...solution.parameters };
  const steps: SolveResult["steps"][number][] = [];
  for (const step of solution.steps) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(step.name))
      throw new ReferenceSolutionError(`Bad step name '${step.name}'`);
    if (Object.hasOwn(scope, step.name))
      throw new ReferenceSolutionError(`Step '${step.name}' redefines a name`);
    let value: number;
    try {
      value = evaluateNode(parse(step.expr), scope);
    } catch (e) {
      throw new ReferenceSolutionError(
        `Step '${step.name}': ${e instanceof ExprError ? e.message : "cannot evaluate"}`,
      );
    }
    scope[step.name] = value;
    steps.push({ name: step.name, value, unit: step.unit, explanation: step.explanation });
  }
  const value = scope[solution.answer];
  if (value === undefined)
    throw new ReferenceSolutionError(`Answer '${solution.answer}' is not a step or parameter`);
  return { value, steps };
}

/** Which MCQ option the computed value selects, if exactly one matches. */
export function optionForValue(
  value: number,
  options: Readonly<Record<string, number>>,
  tolerance = { rel: 1e-3 },
): string | null {
  const hits = Object.entries(options).filter(([, v]) => withinTolerance(value, v, tolerance));
  return hits.length === 1 ? (hits[0] as [string, number])[0] : null;
}

/**
 * Solves a question from its reference solution and checks the stored key
 * against the computation. A key that disagrees with the computation is
 * reported as `key_mismatch` and must not be published.
 */
export function solveWithReference(
  solution: ReferenceSolution,
  key: AnswerKey | null,
): SolveResult {
  let run: ReturnType<typeof runReferenceSolution>;
  try {
    run = runReferenceSolution(solution);
  } catch (e) {
    return {
      confidence: "unverified",
      answer: null,
      steps: [],
      source: "reference_solution",
      detail: (e as Error).message,
    };
  }

  let answer: CandidateAnswer;
  if (solution.optionValues) {
    const option = optionForValue(run.value, solution.optionValues);
    if (!option) {
      return {
        confidence: "key_mismatch",
        answer: null,
        steps: run.steps,
        source: "reference_solution",
        detail: "The computed value matches no option, or more than one.",
      };
    }
    answer = { type: "choice", selected: [option] };
  } else {
    answer = { type: "text", text: String(run.value) };
  }

  if (!key)
    return { confidence: "verified", answer, steps: run.steps, source: "reference_solution" };
  const check = verifyAnswer(key, answer);
  return {
    confidence: check.status === "correct" ? "verified" : "key_mismatch",
    answer,
    steps: run.steps,
    source: "reference_solution",
    detail:
      check.status === "correct"
        ? undefined
        : "The stored answer key disagrees with the computed solution.",
  };
}
