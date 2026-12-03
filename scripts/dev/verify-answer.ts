/**
 * Checks an answer key (and optionally candidate answers) by computation with
 * the EIE engine, for reviewers and validation agents. Offline; no model.
 *
 *   node scripts/dev/verify-answer.ts '<json>'      or   echo '<json>' | node scripts/dev/verify-answer.ts
 *
 * JSON: {
 *   "key": AnswerKey,                         // as in supabase/seed/fixtures/questions.yaml
 *   "solution"?: ReferenceSolution,           // parameters + steps + answer (+ optionValues)
 *   "answers"?: (string | string[])[],        // text answers, or selected option labels
 *   "requireUnit"?: boolean                   // model-output mode: a bare number is not_checkable
 * }
 * Prints JSON: the reference-solution check (verified | key_mismatch | unverified)
 * and each answer's verification. Exit 1 if the key disagrees with the solution.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { solveWithReference } from "../../src/server/engine/solve.ts";
import type { AnswerKey, CandidateAnswer } from "../../src/server/engine/types.ts";
import { verifyAnswer } from "../../src/server/engine/verify.ts";
import { answerKeySchema, referenceSolutionSchema } from "../../src/server/questions/schemas.ts";

const expressionKey = z
  .object({
    type: z.literal("expression"),
    expr: z.string().min(1),
    domains: z.record(z.string(), z.tuple([z.number(), z.number()])).optional(),
  })
  .strict();

const inputSchema = z
  .object({
    key: z.union([answerKeySchema, expressionKey]),
    solution: referenceSolutionSchema.optional(),
    answers: z.array(z.union([z.string(), z.array(z.string())])).default([]),
    requireUnit: z.boolean().default(false),
  })
  .strict();

const text = process.argv[2] ?? readFileSync(0, "utf8");
const parsed = inputSchema.safeParse(JSON.parse(text));
if (!parsed.success) {
  console.error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(2);
}
const { key, solution, answers, requireUnit } = parsed.data;

const out: Record<string, unknown> = {};
if (solution) {
  const r = solveWithReference(solution, key as AnswerKey);
  out.reference_solution = {
    confidence: r.confidence,
    answer: r.answer,
    steps: r.steps,
    detail: r.detail,
  };
}
out.answers = answers.map((a) => {
  const candidate: CandidateAnswer = Array.isArray(a)
    ? { type: "choice", selected: a }
    : { type: "text", text: a };
  return { answer: a, ...verifyAnswer(key as AnswerKey, candidate, { requireUnit }) };
});
console.log(JSON.stringify(out, null, 2));
if (solution && (out.reference_solution as { confidence: string }).confidence === "key_mismatch")
  process.exit(1);
