import { z } from "zod";

/**
 * Trust-boundary schemas for question intake. They mirror the engine's
 * AnswerKey and ReferenceSolution types (src/server/engine/types.ts).
 */
const tolerance = z
  .object({
    abs: z.number().nonnegative().optional(),
    rel: z.number().nonnegative().max(1).optional(),
  })
  .strict();

const label = z.string().regex(/^[A-H]$/);

export const answerKeySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mcq_single"), correct: label }).strict(),
  z.object({ type: z.literal("mcq_multi"), correct: z.array(label).min(1).max(8) }).strict(),
  z
    .object({
      type: z.literal("numerical"),
      value: z.number().finite(),
      tolerance: tolerance.optional(),
      unit: z.string().min(1).max(40).optional(),
    })
    .strict(),
  z.object({ type: z.literal("integer"), value: z.number().int() }).strict(),
]);

const identifier = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/);

export const referenceSolutionSchema = z
  .object({
    parameters: z.record(identifier, z.number().finite()),
    steps: z
      .array(
        z
          .object({
            name: identifier,
            expr: z.string().min(1).max(500),
            unit: z.string().max(40).optional(),
            explanation: z.string().max(500).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(30),
    answer: identifier,
    optionValues: z.record(label, z.number().finite()).optional(),
    tolerance: tolerance.optional(),
  })
  .strict();

export const QUESTION_TYPES = [
  "mcq_single",
  "mcq_multi",
  "numerical",
  "integer",
  "assertion_reason",
  "subjective",
] as const;
export const INGEST_TRACK_CODES = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;

const topicCode = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,127}$/);

export const questionInputSchema = z
  .object({
    code: z.string().regex(/^[a-z0-9][a-z0-9_.-]{1,95}$/),
    type: z.enum(QUESTION_TYPES),
    stem: z.string().trim().min(1).max(10000),
    options: z.record(label, z.string().trim().min(1).max(2000)).optional(),
    key: answerKeySchema,
    solution: referenceSolutionSchema.optional(),
    explanation: z.string().trim().min(1).max(20000),
    // Each track the question is for, with its topic code, or "auto" to let
    // the engine classify it against that track's current syllabus.
    tracks: z
      .partialRecord(z.enum(INGEST_TRACK_CODES), z.union([topicCode, z.literal("auto")]))
      .refine((t) => Object.keys(t).length > 0, "Map the question to at least one track"),
  })
  .strict();

export type QuestionInput = z.infer<typeof questionInputSchema>;

export const fixtureFileSchema = z
  .object({
    generated_by: z.string().min(1),
    generated_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    questions: z.array(questionInputSchema).min(1),
  })
  .strict();
