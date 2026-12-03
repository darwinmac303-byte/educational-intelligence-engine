import { z } from "zod";

export const startAttemptSchema = z
  .object({
    track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]),
    mode: z.enum(["practice", "exam"]),
    subject: z
      .string()
      .regex(/^[a-z_]{2,40}$/)
      .optional(),
    chapter: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{1,63}$/)
      .optional(),
    count: z.coerce.number().int().min(1).max(200).default(10),
    durationMinutes: z.coerce.number().int().min(1).max(240).optional(),
  })
  .strict()
  .refine((v) => v.mode === "practice" || v.durationMinutes !== undefined, {
    message: "Set a duration for an exam.",
    path: ["durationMinutes"],
  });

export const saveAnswerSchema = z
  .object({
    selected: z.array(z.string().max(1)).max(8).optional(),
    text: z.string().max(100).optional(),
    markedForReview: z.boolean().default(false),
    timeSpentMs: z.number().int().min(0).max(86_400_000).default(0),
    clientSeq: z.number().int().min(0).default(0),
    answeredAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export const uuidSchema = z.string().uuid();
