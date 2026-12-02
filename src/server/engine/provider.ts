import type { CandidateAnswer, QuestionType } from "./types.ts";

/**
 * A reasoning model behind the engine. The engine never trusts a provider's
 * answer on its own: it verifies it by computation where it can and labels
 * it `unverified` otherwise (docs/AI_ARCHITECTURE.md §5).
 *
 * No paid provider is connected (₹0 constraint). `NullProvider` is the
 * default; `ScriptedProvider` is for tests and evaluation dry runs.
 */
export type ProviderQuestion = {
  readonly id: string;
  readonly type: QuestionType;
  readonly stem: string;
  readonly options?: readonly { readonly label: string; readonly body: string }[];
  readonly trackCode: string;
};

export type ProviderResult =
  | {
      readonly status: "answered";
      readonly answer: CandidateAnswer;
      readonly rationale?: string;
      readonly model: string;
    }
  | { readonly status: "unavailable"; readonly reason: string };

export interface SolverProvider {
  readonly id: string;
  solve(question: ProviderQuestion): Promise<ProviderResult>;
}

export class NullProvider implements SolverProvider {
  readonly id = "none";
  async solve(): Promise<ProviderResult> {
    return {
      status: "unavailable",
      reason: "No model provider is configured (paid providers need the owner's approval).",
    };
  }
}

/** Returns pre-set answers by question id. For tests and dry runs only. */
export class ScriptedProvider implements SolverProvider {
  readonly id = "scripted";
  private readonly answers: ReadonlyMap<string, CandidateAnswer>;
  constructor(answers: ReadonlyMap<string, CandidateAnswer>) {
    this.answers = answers;
  }
  async solve(q: ProviderQuestion): Promise<ProviderResult> {
    const answer = this.answers.get(q.id);
    return answer
      ? { status: "answered", answer, model: "scripted" }
      : { status: "unavailable", reason: "No scripted answer for this question." };
  }
}
