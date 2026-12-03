import { z } from "zod";

/**
 * The syllabus-map format written by the EIE-Bench tooling (eval/syllabus/*.yaml,
 * docs/eval/SYLLABUS_MAPS.md). The app reads the same files so there is one
 * source-cited extraction of each official syllabus, not two.
 * Only the fields the curriculum needs are validated; patterns and marking
 * are ignored here (they belong to the exam engine).
 */
const ref = z.string().regex(/^[a-z0-9][a-z0-9_.-]*$/);

const sourceLoc = z.object({
  source: ref,
  page: z.number().int().positive().nullish(),
  section: z.string().nullish(),
});

const sourceDoc = z.object({
  id: ref,
  title: z.string().min(1),
  publisher: z.string().min(1),
  exam_cycle: z.string().min(1),
  received_via: z.enum(["direct_download", "owner_upload", "synthetic"]),
  url: z.string().nullish(),
  retrieved_on: z.union([z.string(), z.date()]).nullish(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullish(),
  size_bytes: z.number().int().positive().nullish(),
  pages: z.number().int().positive().nullish(),
  notes: z.string().nullish(),
});

const topic = z.object({ id: ref, text: z.string().min(1) });

const chapter = z.object({
  id: ref,
  name: z.string().min(1),
  source: sourceLoc,
  topics: z.array(topic).default([]),
  weight: z.number().positive().nullish(),
});

const unit = z.object({
  id: ref,
  name: z.string().min(1),
  source: sourceLoc,
  chapters: z.array(chapter).min(1),
  class_level: z.number().int().min(1).max(12).nullish(),
});

const subject = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(1),
  units: z.array(unit).min(1),
});

export const syllabusMapSchema = z.object({
  map_id: ref,
  track: z.enum(["cbse", "jee_main", "jee_advanced", "neet"]),
  exam_cycle: z.string().min(1),
  synthetic: z.boolean(),
  description: z.string().min(1),
  status: z.enum(["draft", "confirmed"]),
  confirmation: z
    .object({ confirmed_by: z.string(), confirmed_on: z.union([z.string(), z.date()]) })
    .nullish(),
  sources: z.array(sourceDoc).min(1),
  subjects: z.array(subject).min(1),
  notes: z.array(z.string()).default([]),
});

export type SyllabusMap = z.infer<typeof syllabusMapSchema>;

/** Map track names to the exam_tracks.code values in the database. */
export const TRACK_CODES: Record<SyllabusMap["track"], string> = {
  cbse: "CBSE",
  jee_main: "JEE_MAIN",
  jee_advanced: "JEE_ADV",
  neet: "NEET_UG",
};
