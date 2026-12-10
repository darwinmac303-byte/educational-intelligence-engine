import { z } from "zod";
import { ROLES } from "@/server/authz/permissions";

/**
 * Inputs and outputs of the owner-console database functions
 * (supabase/migrations/20261210100000_owner_console.sql). Inputs are
 * validated here before any call; outputs are parsed so a schema drift
 * fails closed instead of rendering half-known data.
 */
const count = z.number().int().nonnegative();
const uuid = z.uuid();
const ts = z.string();

export const ACCOUNT_STATUSES = ["active", "suspended"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Staff roles the Owner may grant in the app. Never `student` or `super_admin`. */
export const GRANTABLE_ROLES = ROLES.filter(
  (r): r is Exclude<(typeof ROLES)[number], "student" | "super_admin"> =>
    r !== "student" && r !== "super_admin",
);
export type GrantableRole = (typeof GRANTABLE_ROLES)[number];

export const STUDENT_PAGE_SIZE = 25;

export const studentQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  kind: z.enum(["synthetic", "real"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});
export type StudentQuery = z.infer<typeof studentQuerySchema>;

export const studentRowSchema = z.object({
  id: uuid,
  display_name: z.string().nullable(),
  email: z.string().nullable(),
  is_synthetic: z.boolean(),
  account_status: z.enum(ACCOUNT_STATUSES),
  class_level: z.string().nullable(),
  confirmed: z.boolean(),
  created_at: ts,
  last_sign_in_at: ts.nullable(),
  tracks: z.array(z.string()),
});
export type StudentRow = z.infer<typeof studentRowSchema>;

export const studentListSchema = z.object({ total: count, rows: z.array(studentRowSchema) });
export type StudentList = z.infer<typeof studentListSchema>;

export const studentDetailSchema = z.object({
  id: uuid,
  display_name: z.string().nullable(),
  email: z.string().nullable(),
  is_synthetic: z.boolean(),
  account_status: z.enum(ACCOUNT_STATUSES),
  status_changed_at: ts.nullable(),
  status_reason: z.string().nullable(),
  class_level: z.string().nullable(),
  is_minor: z.boolean().nullable(),
  onboarded: z.boolean(),
  confirmed: z.boolean(),
  created_at: ts,
  last_sign_in_at: ts.nullable(),
  enrollments: z.array(
    z.object({
      track_code: z.string(),
      track_name: z.string(),
      target_year: z.number().int().nullable(),
      is_primary: z.boolean(),
      enrolled_at: ts,
    }),
  ),
  attempts: z.object({
    practice: count,
    exam: count,
    submitted: count,
    last_started_at: ts.nullable(),
  }),
});
export type StudentDetail = z.infer<typeof studentDetailSchema>;

export const setStudentStatusSchema = z
  .object({
    userId: uuid,
    status: z.enum(ACCOUNT_STATUSES),
    reason: z.string().trim().max(500).optional().default(""),
  })
  .refine((v) => v.status === "active" || v.reason.length >= 3, {
    message: "Give a reason of at least 3 characters.",
    path: ["reason"],
  });

export const staffAccountSchema = z.object({
  id: uuid,
  email: z.string().nullable(),
  display_name: z.string().nullable(),
  is_synthetic: z.boolean(),
  account_status: z.enum(ACCOUNT_STATUSES),
  confirmed: z.boolean(),
  created_at: ts,
  last_sign_in_at: ts.nullable(),
  roles: z.array(
    z.object({ role: z.enum(ROLES), granted_at: ts, granted_by: uuid.nullable() }),
  ),
  is_student: z.boolean(),
});
export type StaffAccount = z.infer<typeof staffAccountSchema>;

export const roleChangeSchema = z.object({
  userId: uuid,
  role: z.enum(GRANTABLE_ROLES),
});

export const findAccountSchema = z.object({
  email: z.email("Enter a full e-mail address.").max(320),
});

export const flagChangeSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_.]{1,63}$/),
  enabled: z.enum(["true", "false"]).transform((v) => v === "true"),
});

const topicSchema = z.object({ code: z.string(), name: z.string(), removed: z.boolean() });
const chapterSchema = z.object({
  code: z.string(),
  name: z.string(),
  weight: z.number().nullable(),
  removed: z.boolean(),
  topics: z.array(topicSchema),
  questions: count,
});
export const curriculumSchema = z.object({
  track: z.object({ code: z.string(), name: z.string() }),
  versions: z.array(
    z.object({
      id: uuid,
      code: z.string(),
      exam_cycle: z.string(),
      status: z.enum(["draft", "confirmed", "superseded", "retired"]),
      is_current: z.boolean(),
      confirmed_on: z.string().nullable(),
      known_gaps: z.array(z.string()),
      notes: z.array(z.string()),
      sources: z.array(
        z.object({ title: z.string(), kind: z.string(), url: z.string().nullable() }),
      ),
    }),
  ),
  selected: uuid.nullable(),
  units: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      class_level: z.string().nullable(),
      subject_code: z.string(),
      subject_name: z.string(),
      chapters: z.array(chapterSchema),
    }),
  ),
});
export type Curriculum = z.infer<typeof curriculumSchema>;

export const confirmVersionSchema = z.object({
  versionId: uuid,
  typedCode: z.string().trim().min(1, "Type the version code.").max(64),
});

export const contentInventorySchema = z.object({
  questions_by_track_state: z.array(
    z.object({ track: z.string(), state: z.string(), count }),
  ),
  questions_by_origin: z.record(z.string(), count),
  questions_unmapped: count,
  knowledge_by_status: z.record(z.string(), count),
  materials_by_status: z.record(z.string(), count),
  explanations: count,
});
export type ContentInventory = z.infer<typeof contentInventorySchema>;
