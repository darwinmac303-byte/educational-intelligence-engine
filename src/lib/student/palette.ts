/**
 * Question palette states for the exam interface (S-17). Derived from the
 * stored response status, so no new data is needed (FINAL_IMPLEMENTATION_PLAN
 * §3). Every state has a text label and a shape, never colour alone.
 */

export type ResponseStatus = "visited" | "answered" | "marked" | "answered_marked";

export const PALETTE_STATES = [
  "not_visited",
  "not_answered",
  "answered",
  "marked",
  "answered_marked",
] as const;
export type PaletteState = (typeof PALETTE_STATES)[number];

export const PALETTE_META: Record<
  PaletteState,
  {
    readonly label: string;
    readonly shape: "square" | "notched" | "tick" | "circle" | "circle-tick";
  }
> = {
  not_visited: { label: "Not visited", shape: "square" },
  not_answered: { label: "Not answered", shape: "notched" },
  answered: { label: "Answered", shape: "tick" },
  marked: { label: "Marked for review", shape: "circle" },
  answered_marked: { label: "Answered and marked for review", shape: "circle-tick" },
};

export function stateFromStatus(status: ResponseStatus | string | null | undefined): PaletteState {
  switch (status) {
    case "visited":
      return "not_answered";
    case "answered":
      return "answered";
    case "marked":
      return "marked";
    case "answered_marked":
      return "answered_marked";
    default:
      return "not_visited";
  }
}

/** The state the student sees from what is on screen, before or after a save. */
export function stateFromDraft(draft: {
  readonly visited: boolean;
  readonly answered: boolean;
  readonly marked: boolean;
}): PaletteState {
  if (draft.marked) return draft.answered ? "answered_marked" : "marked";
  if (draft.answered) return "answered";
  return draft.visited ? "not_answered" : "not_visited";
}

/** The status a save sends, mirroring the server rule in saveAnswer. */
export function statusFor(answered: boolean, marked: boolean): ResponseStatus {
  if (marked) return answered ? "answered_marked" : "marked";
  return answered ? "answered" : "visited";
}

export function countStates(states: readonly PaletteState[]): Record<PaletteState, number> {
  const counts = Object.fromEntries(PALETTE_STATES.map((s) => [s, 0])) as Record<
    PaletteState,
    number
  >;
  for (const s of states) counts[s] += 1;
  return counts;
}

/** Answered questions, including answered-and-marked ones (both are scored in the EIE practice format). */
export function answeredCount(counts: Record<PaletteState, number>): number {
  return counts.answered + counts.answered_marked;
}
