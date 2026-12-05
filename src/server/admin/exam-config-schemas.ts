import { z } from "zod";

/**
 * Exam configuration (ADR-033, accepted with the owner's conditions on
 * 2026-12-05). These schemas mirror the closed set the database accepts;
 * the database validates again and is the authority.
 */
export const TRACK_STATUSES = ["planned", "internal", "beta", "active", "retired"] as const;
export type TrackStatus = (typeof TRACK_STATUSES)[number];

export const QUESTION_FORMATS = [
  "mcq_single",
  "mcq_multi",
  "numerical",
  "integer",
  "assertion_reason",
  "subjective",
] as const;

/** CBSE may configure classes 8–12 (owner, 2026-12-05); other tracks 11, 12 and droppers. */
export function classLevelsFor(trackCode: string): readonly string[] {
  return trackCode === "CBSE" ? ["8", "9", "10", "11", "12"] : ["11", "12", "dropper"];
}

const optionalInt = (min: number, max: number) =>
  z
    .union([z.literal(""), z.coerce.number().int().min(min).max(max)])
    .transform((v) => (v === "" ? undefined : v));

export const draftInputSchema = z.object({
  classLevels: z.array(z.string().regex(/^(8|9|10|11|12|dropper)$/)).max(6),
  questionFormats: z.array(z.enum(QUESTION_FORMATS)).max(QUESTION_FORMATS.length),
  syllabusVersion: z.string().max(64),
  markingSchemes: z.array(z.string().regex(/^[a-z0-9][a-z0-9_.-]{1,63}$/)).max(20),
  numericDecimalPlaces: optionalInt(0, 4),
  integerMin: optionalInt(-1_000_000, 1_000_000),
  integerMax: optionalInt(-1_000_000, 1_000_000),
  notes: z.string().max(2000),
});
export type DraftInput = z.input<typeof draftInputSchema>;

export const statusChangeSchema = z.object({
  status: z.enum(TRACK_STATUSES),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters.").max(500),
});

export const trackCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,31}$/);
export const configIdSchema = z.string().uuid();

const configurationSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  state: z.enum(["draft", "published", "retired"]),
  class_levels: z.array(z.string()),
  question_formats: z.array(z.string()),
  syllabus_version: z.string().nullable(),
  marking_scheme_codes: z.array(z.string()),
  answer_rules: z.record(z.string(), z.unknown()),
  notes: z.string().nullable(),
  created_at: z.string(),
  published_at: z.string().nullable(),
  retired_at: z.string().nullable(),
  is_current: z.boolean(),
  problems: z.array(z.string()),
});
export type ExamConfiguration = z.infer<typeof configurationSchema>;

export const examConfigurationsSchema = z.object({
  track: z.object({
    code: z.string(),
    name: z.string(),
    status: z.enum(TRACK_STATUSES),
    current_configuration_id: z.string().nullable(),
  }),
  configurations: z.array(configurationSchema),
  syllabus_versions: z.array(z.object({ code: z.string(), status: z.string() })),
  marking_schemes: z.array(z.string()),
});
export type ExamConfigurations = z.infer<typeof examConfigurationsSchema>;
