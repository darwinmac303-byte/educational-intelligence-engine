import { z } from "zod";

/** Manual material intake (PF-4). Mirrors the database's closed sets. */
export const PROVENANCE_CLASSES = [
  "official",
  "third_party_verified",
  "third_party_unverified",
  "owner_supplied_pending",
] as const;
export const INTAKE_STATUSES = [
  "uploaded",
  "awaiting_rights",
  "rights_recorded",
  "extracted",
  "in_review",
  "reviewed",
  "rejected",
  "withdrawn",
] as const;
export const CURRICULUM_KINDS = [
  "cbse_requirement",
  "ncert_material",
  "iit_foundation",
  "exam_document",
  "coaching_material",
  "other",
] as const;
export const MATERIAL_TYPES = [
  "textbook",
  "module",
  "question_bank",
  "solutions",
  "notes",
  "previous_paper",
  "sample_paper",
  "marking_scheme",
  "syllabus",
  "bulletin",
  "other",
] as const;
export const INTAKE_CLASS_LEVELS = ["6", "7", "8", "9", "10", "11", "12", "dropper"] as const;

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const uploadMetaSchema = z.object({
  provenance: z.enum(["official", "third_party_unverified", "owner_supplied_pending"], {
    error: "Choose a provenance.",
  }),
  claimedSource: z.string().trim().min(1, "Say where the file came from.").max(500),
  publicationDate: z.union([z.literal(""), z.iso.date()]).transform((v) => (v === "" ? null : v)),
  claimedLicence: z.string().max(2000),
});
export type UploadMeta = z.input<typeof uploadMetaSchema>;

export const classifySchema = z.object({
  provenance: z.enum(PROVENANCE_CLASSES),
  curriculumKind: z.enum(CURRICULUM_KINDS),
  materialType: z.enum(MATERIAL_TYPES),
  trackCodes: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{1,31}$/)).max(8),
  classLevels: z.array(z.enum(INTAKE_CLASS_LEVELS)).max(8),
  subjectCodes: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/)).max(10),
  verificationEvidence: z.string().max(4000),
  verifiedAgainst: z.string().max(200),
  notes: z.string().max(2000),
});

export const closeSchema = z.object({
  status: z.enum(["withdrawn", "rejected"]),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters.").max(1000),
});

export const uploadIdSchema = z.string().uuid();

const classificationSchema = z.object({
  version: z.number().int(),
  provenance: z.enum(PROVENANCE_CLASSES),
  curriculum_kind: z.enum(CURRICULUM_KINDS),
  material_type: z.enum(MATERIAL_TYPES),
  track_codes: z.array(z.string()),
  class_levels: z.array(z.string()),
  subject_codes: z.array(z.string()),
  verification_evidence: z.string().nullable(),
  verified_against: z.string().nullable(),
  notes: z.string().nullable(),
  created_at: z.string(),
});

export const EXTRACTION_STATUSES = ["pending", "extracted", "needs_ocr", "failed"] as const;

const extractionRunSchema = z.object({
  run_number: z.number().int(),
  status: z.enum(EXTRACTION_STATUSES),
  extractor: z.record(z.string(), z.unknown()),
  page_count: z.number().int(),
  needs_ocr_pages: z.array(z.number().int()),
  segment_count: z.number().int(),
  exact_duplicate_count: z.number().int(),
  error: z.string().nullable(),
  created_at: z.string(),
});
export type ExtractionRun = z.infer<typeof extractionRunSchema>;

export const materialUploadSchema = z.object({
  id: z.string(),
  original_filename: z.string(),
  sha256: z.string(),
  size_bytes: z.number(),
  mime_type: z.string(),
  claimed_source: z.string(),
  publication_date: z.string().nullable(),
  claimed_licence: z.string().nullable(),
  supersedes_id: z.string().nullable(),
  intake_status: z.enum(INTAKE_STATUSES),
  status_reason: z.string().nullable(),
  created_at: z.string(),
  uploaded_by_me: z.boolean().nullable(),
  classification: classificationSchema.nullable(),
  source: z
    .object({ id: z.string(), code: z.string(), title: z.string(), tier: z.string() })
    .nullable(),
  rights_recorded_at: z.string().nullable(),
  document_id: z.string().nullable(),
  runs: z.array(extractionRunSchema),
});
export type MaterialUpload = z.infer<typeof materialUploadSchema>;

export const materialUploadDetailSchema = materialUploadSchema.extend({
  storage_path: z.string(),
  history: z.array(classificationSchema),
  review: z.object({
    version_hash: z.string().nullable(),
    segment_count: z.number().int(),
    counting_approvals: z.number().int(),
    decided_by_me: z.boolean(),
    may_review: z.boolean(),
    owner_accounts_listed: z.boolean(),
    decisions: z.array(
      z.object({
        decision: z.enum(["approve", "reject"]),
        notes: z.string(),
        created_at: z.string(),
        current_version: z.boolean(),
        by_me: z.boolean().nullable(),
      }),
    ),
  }),
});

export const reviewSchema = z.strictObject({
  versionHash: z.string().regex(/^[0-9a-f]{64}$/, "Reload the page and try again."),
  decision: z.enum(["approve", "reject"], { error: "Choose approve or reject." }),
  notes: z.string().trim().min(10, "Say what you checked, in at least 10 characters.").max(4000),
});
export type MaterialUploadDetail = z.infer<typeof materialUploadDetailSchema>;

export const intakeSourceSchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  publisher: z.string(),
  tier: z.string(),
  permits_store: z.boolean(),
});
export type IntakeSource = z.infer<typeof intakeSourceSchema>;

export const materialSegmentSchema = z.object({
  ordinal: z.number().int(),
  kind: z.string(),
  content: z.string(),
  truncated: z.boolean(),
  content_hash: z.string(),
  page_start: z.number().int().nullable(),
  page_end: z.number().int().nullable(),
  chapter_label: z.string().nullable(),
  duplicates: z.array(
    z.object({ source_code: z.string(), document_id: z.string(), ordinal: z.number().int() }),
  ),
});
export type MaterialSegment = z.infer<typeof materialSegmentSchema>;
