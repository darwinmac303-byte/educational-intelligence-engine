/**
 * How the runners talk to the server. The real transport calls the existing
 * attempt API; the demo transport (dev-only previews) answers locally from
 * synthetic demo keys and never touches the network.
 */
import type { SavePayload } from "@/lib/student/answer-queue";

export type Graded = {
  readonly isCorrect: boolean;
  readonly score: number;
  readonly key: unknown;
  readonly explanation: string | null;
};

export type SaveOutcome =
  | { readonly kind: "saved"; readonly graded: Graded | null }
  | { readonly kind: "stale" }
  /** The device could not reach the server: keep the answer and retry. */
  | { readonly kind: "offline" }
  /** The server refused the save (closed attempt, time up, invalid answer). */
  | { readonly kind: "refused"; readonly message: string };

export type SubmitOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string; readonly offline: boolean };

export type Transport = {
  save(questionId: string, payload: SavePayload): Promise<SaveOutcome>;
  submit(): Promise<SubmitOutcome>;
};

export function apiTransport(attemptId: string): Transport {
  return {
    async save(questionId, payload) {
      let res: Response;
      try {
        res = await fetch(`/api/v1/attempt-questions/${questionId}/response`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        return { kind: "offline" };
      }
      if (res.status >= 500 || res.status === 0) return { kind: "offline" };
      const body = (await res.json().catch(() => null)) as {
        data?: {
          saved?: boolean;
          graded?: boolean;
          isCorrect?: boolean;
          score?: number;
          key?: unknown;
          explanation?: string | null;
        };
        error?: { message?: string };
      } | null;
      if (!res.ok)
        return { kind: "refused", message: body?.error?.message ?? "Could not save your answer." };
      const d = body?.data;
      if (d?.saved === false) return { kind: "stale" };
      return {
        kind: "saved",
        graded: d?.graded
          ? {
              isCorrect: !!d.isCorrect,
              score: d.score ?? 0,
              key: d.key ?? null,
              explanation: d.explanation ?? null,
            }
          : null,
      };
    },
    async submit() {
      let res: Response;
      try {
        res = await fetch(`/api/v1/attempts/${attemptId}/submit`, { method: "POST" });
      } catch {
        return {
          ok: false,
          message: "You are offline. Submit again when you are back online.",
          offline: true,
        };
      }
      if (res.ok) return { ok: true };
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      return {
        ok: false,
        message: body?.error?.message ?? "Could not submit. Please try again.",
        offline: false,
      };
    },
  };
}

/** Synthetic keys for the dev-only previews: key per question id. */
export type DemoKeys = Readonly<
  Record<
    string,
    {
      readonly correct: readonly string[] | number;
      readonly explanation: string;
      /** The demo question's marking (the preview shows the same numbers). */
      readonly marks: { readonly correct: number; readonly incorrect: number };
    }
  >
>;

export function demoTransport(mode: "practice" | "exam", keys: DemoKeys): Transport {
  return {
    async save(questionId, payload) {
      await new Promise((r) => setTimeout(r, 120));
      const k = keys[questionId];
      const answered = payload.selected.length > 0 || payload.text.trim() !== "";
      if (mode === "exam" || !k || !answered) return { kind: "saved", graded: null };
      const isCorrect = Array.isArray(k.correct)
        ? [...payload.selected].sort().join() === [...k.correct].sort().join()
        : Number(payload.text) === k.correct;
      return {
        kind: "saved",
        graded: {
          isCorrect,
          score: isCorrect ? k.marks.correct : k.marks.incorrect,
          key: Array.isArray(k.correct)
            ? {
                type: k.correct.length === 1 ? "mcq_single" : "mcq_multi",
                correct: k.correct.length === 1 ? k.correct[0] : k.correct,
              }
            : { type: "numeric", value: k.correct },
          explanation: k.explanation,
        },
      };
    },
    async submit() {
      return { ok: true };
    },
  };
}
