/**
 * Scoring for EIE-03 evaluation sets (eval/engine/solver-*.yaml). Pure.
 * The expected values are the set author's; agreement with them is an
 * engineering indicator, not EIE-04 verification and not human review.
 */
import { z } from "zod";
import { toSI } from "../understand/understand.ts";
import { sameDimension } from "../units.ts";
import type { SolveOutcome } from "./solver.ts";

const TRACKS = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;

export const solverSetSchema = z
  .object({
    set: z.string(),
    blind: z.boolean().optional(),
    author: z.string().optional(),
    note: z.string().optional(),
    items: z
      .array(
        z
          .object({
            id: z.string(),
            track: z.enum(TRACKS),
            stem: z.string().min(1),
            expect: z.union([
              z.literal("abstain"),
              z
                .object({
                  value: z.number(),
                  unit: z.string().min(1),
                  rel_tol: z.number().positive().max(0.1).default(0.01),
                })
                .strict()
                .refine((e) => toSI(e.value, e.unit) !== undefined, {
                  message: "unit not readable by the engine",
                }),
            ]),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine((s) => new Set(s.items.map((i) => i.id)).size === s.items.length, {
    message: "duplicate item ids",
  });

export type SolverSet = z.infer<typeof solverSetSchema>;
export type SolverItem = SolverSet["items"][number];

/**
 * correct / wrong: solved, and the value agrees (or not) with the key.
 * abstained: the key has a value, the solver abstained (safe, lost coverage).
 * correct_abstain: the key says abstain and the solver did.
 * should_abstain: the key says abstain and the solver answered (counted as wrong).
 */
export type ItemOutcome = "correct" | "wrong" | "abstained" | "correct_abstain" | "should_abstain";

export function scoreItem(item: SolverItem, out: SolveOutcome): ItemOutcome {
  if (item.expect === "abstain")
    return out.status === "abstained" ? "correct_abstain" : "should_abstain";
  if (out.status === "abstained") return "abstained";
  const want = toSI(item.expect.value, item.expect.unit);
  const got = toSI(out.value, out.unit);
  if (!want || !got || !sameDimension(want.dim, got.dim)) return "wrong";
  const tol = item.expect.rel_tol * Math.max(Math.abs(want.si), 1e-12);
  return Math.abs(got.si - want.si) <= tol ? "correct" : "wrong";
}

export type Tally = {
  n: number;
  answerable: number;
  correct: number;
  wrong: number;
  abstained: number;
  correctAbstain: number;
  shouldAbstain: number;
  /** correct / answerable */
  coverage: number | null;
  /** correct / (correct + wrong + shouldAbstain): of the answers given, how many agree with the key */
  precision: number | null;
};

export function tally(outcomes: readonly ItemOutcome[]): Tally {
  const c = (o: ItemOutcome) => outcomes.filter((x) => x === o).length;
  const correct = c("correct");
  const wrong = c("wrong");
  const shouldAbstain = c("should_abstain");
  const answerable = correct + wrong + c("abstained");
  const answered = correct + wrong + shouldAbstain;
  return {
    n: outcomes.length,
    answerable,
    correct,
    wrong,
    abstained: c("abstained"),
    correctAbstain: c("correct_abstain"),
    shouldAbstain,
    coverage: answerable ? correct / answerable : null,
    precision: answered ? correct / answered : null,
  };
}
