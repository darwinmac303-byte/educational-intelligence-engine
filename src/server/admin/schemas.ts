import { z } from "zod";

/** Shapes returned by the admin_* database functions (PF-2). */
const count = z.number().int().nonnegative();
/** null = suppressed (fewer than five real students, or hidden so another cell cannot be recovered). */
const suppressed = count.nullable();

export const overviewSchema = z.object({
  generated_at: z.string(),
  suppression_threshold: count,
  accounts: z.object({
    real_students: suppressed,
    synthetic_students: count,
    real_staff: count,
    synthetic_staff: count,
  }),
  tracks: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      real_enrolled: suppressed,
      synthetic_enrolled: count,
      real_active_7d: suppressed,
      synthetic_active_7d: count,
      synthetic_attempts_7d: count,
    }),
  ),
  questions: z.object({
    total: count,
    by_state: z.record(z.string(), count),
    by_origin: z.record(z.string(), count),
  }),
  knowledge: z.object({ total: count, approved: count }),
  sources: z.object({ sources: count, documents: count, segments: count }),
});
export type Overview = z.infer<typeof overviewSchema>;

export const examTracksSchema = z.array(
  z.object({
    code: z.string(),
    name: z.string(),
    board: z.string(),
    status: z.enum(["planned", "internal", "beta", "active", "retired"]),
    current_configuration: z.number().int().nullable(),
    syllabus_versions: z.array(
      z.object({
        code: z.string(),
        exam_cycle: z.string(),
        status: z.string(),
        is_current: z.boolean(),
        known_gaps: z.array(z.string()),
      }),
    ),
    chapters_mapped: count,
    questions: count,
    questions_published: count,
    marking_schemes: z.array(
      z.object({
        code: z.string(),
        correct: z.number(),
        incorrect: z.number(),
        unanswered: z.number(),
        is_official: z.boolean(),
        question_types: z.array(z.string()),
        description: z.string(),
      }),
    ),
  }),
);
export type AdminExamTrack = z.infer<typeof examTracksSchema>[number];

export const knowledgeCoverageSchema = z.object({
  by_store_status: z.array(z.object({ store: z.string(), status: z.string(), count })),
  by_track: z.array(
    z.object({ code: z.string(), name: z.string(), entries: count, chapters: count }),
  ),
  knowledge_version: z.string().nullable(),
});
export type KnowledgeCoverage = z.infer<typeof knowledgeCoverageSchema>;

export const auditQuerySchema = z.object({
  before: z.coerce.number().int().positive().optional(),
  entity: z
    .string()
    .regex(/^[a-z_]{1,100}$/)
    .optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;
