import { z } from "zod";

/**
 * The Examination Source Registry: an inventory of official examination
 * documents (syllabi, bulletins, sample papers, marking schemes, previous
 * papers, answer keys, notices) with provenance, checksums, version status
 * and licensing status. Canonical copy: content/registry/exam_sources.yaml.
 * Human-readable report: docs/EXAM_SOURCE_REGISTRY.md.
 *
 * This registry is an INVENTORY, not a licence register. Nothing listed here
 * is approved educational content or part of the Knowledge Layer, and
 * nothing here grants any use: rights are governed only by
 * content/registry/sources.yaml (CONTENT_PIPELINE.md §6). The checks below
 * enforce that separation mechanically:
 *
 * - every document is `knowledge_layer: excluded`;
 * - no licence status here can express permission (there is no "cleared");
 * - every document from an official host is flagged for legal review;
 * - `official: true` is allowed only for hosts of the examining authority;
 * - stored copies are bare file names in the out-of-repo quarantine area,
 *   never repository paths.
 */

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{2,95}$/);
const isoDate = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.date().transform((d) => d.toISOString().slice(0, 10)),
]);
const httpsUrl = z.string().regex(/^https:\/\/\S+$/, "must be an https URL");

export const EXAMS = [
  "CBSE",
  "JEE_MAIN",
  "JEE_ADV",
  "NEET_UG",
  "NIFT",
  "OLYMPIAD",
  "FOUNDATION",
] as const;
export const DOCUMENT_TYPES = [
  "curriculum",
  "syllabus",
  "information_bulletin",
  "prospectus",
  "admission_guidelines",
  "sample_paper",
  "marking_scheme",
  "question_paper",
  "answer_key",
  "solutions",
  "notice",
  "faq",
  "brochure",
  "press_release",
  "statistics",
] as const;
/** Deliberately has no value meaning "permitted": see the module comment. */
export const EXAM_LICENCE_STATUSES = [
  "permission_required",
  "all_rights_reserved",
  "no_terms_found",
  "not_applicable",
] as const;
export const RETRIEVAL = ["hashed", "unavailable"] as const;
export const VERSION_STATUSES = ["current", "superseded", "withdrawn"] as const;

/**
 * Hosts operated by the examining authorities themselves. The NTA's
 * documents are served from the Government of India S3WaaS CDN.
 */
export const OFFICIAL_HOSTS = [
  "cbseacademic.nic.in",
  "www.cbse.gov.in",
  "jeemain.nta.nic.in",
  "neet.nta.nic.in",
  "cdnbbsr.s3waas.gov.in",
  "jeeadv.ac.in",
  "nift.ac.in",
  "olympiads.hbcse.tifr.res.in",
] as const;

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const examDocumentSchema = z
  .object({
    id,
    exam: z.enum(EXAMS),
    authority: z.string().min(3),
    official: z.boolean(),
    document_type: z.enum(DOCUMENT_TYPES),
    title: z.string().min(3),
    subjects: z.array(z.string().regex(/^[a-z_]+$/)),
    classes: z.array(z.number().int().min(1).max(12)),
    academic_year: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .nullable(),
    exam_year: z.number().int().min(2000).max(2100).nullable(),
    source_url: httpsUrl,
    source_page: httpsUrl.nullable(),
    retrieved_on: isoDate,
    retrieval: z.enum(RETRIEVAL),
    http_status: z.number().int(),
    format: z.enum(["pdf", "zip", "unknown"]).nullable(),
    bytes: z.number().int().positive().nullable(),
    sha256: sha256.nullable(),
    archive_entries: z.number().int().nonnegative().optional(),
    server_last_modified: isoDate.nullable(),
    pdf_creation_date: isoDate.nullable(),
    pdf_modification_date: isoDate.nullable(),
    stored_copy: z
      .string()
      .regex(/^EIESRC__[A-Za-z0-9_.-]+\.pdf$/, "a bare EIESRC__ file name in the quarantine area")
      .nullable(),
    version_status: z.enum(VERSION_STATUSES),
    licence: z
      .object({ status: z.enum(EXAM_LICENCE_STATUSES), basis: z.string().min(10) })
      .strict(),
    legal_review: z.boolean(),
    knowledge_layer: z.literal("excluded"),
    notes: z.string().nullable(),
  })
  .strict();

export const examGapSchema = z
  .object({
    id,
    exam: z.enum(EXAMS),
    item: z.string().min(3),
    status: z.enum([
      "not_published_yet",
      "unavailable_officially",
      "withdrawn",
      "not_found",
      "partial",
      "not_collected",
      "not_published_officially",
      "listed_not_hashed",
      "no_official_authority",
    ]),
    checked_url: httpsUrl.nullable(),
    notes: z.string().min(3),
  })
  .strict();

export const examDiscrepancySchema = z
  .object({
    id,
    exams: z.array(z.enum(EXAMS)).min(1),
    summary: z.string().min(10),
    documents: z.array(id),
    status: z.enum(["open", "resolved"]),
    recommended_action: z.string().min(3),
  })
  .strict();

export const thirdPartySchema = z
  .object({
    name: z.string().min(3),
    examples: z.array(httpsUrl),
    status: z.enum(["not_used", "context_only"]),
    reason: z.string().min(10),
  })
  .strict();

/**
 * Copies found on NON-authority sites (coaching and news sites, personal
 * sites, schools, other government bodies) of documents the examining
 * authority no longer serves or never published. They are kept apart from
 * `documents` on purpose: they are never official, never in the Knowledge
 * Layer, and their provenance is only what the cross-checks show.
 */
export const UNVERIFIED_RELATIONS = [
  /** The authority's own document, re-encoded or re-uploaded by someone else. */
  "reupload_of_official",
  /** Pages taken out of an official document, possibly with added marks. */
  "extract_of_official",
  /** Written by the third party; claims to follow an official source. */
  "third_party_compilation",
  /** Written before the official release; a guess, not a copy. */
  "prediction",
  /** A school's or another body's own teaching scheme. */
  "institution_scheme",
] as const;
export const UNVERIFIED_ASSESSMENTS = [
  /** Agrees with an independent copy or the official text in the cross-check. */
  "consistent_with_cross_check",
  "unconfirmed",
  /** Must not be used even as a reference. */
  "unreliable",
] as const;

export const unverifiedCopySchema = z
  .object({
    id,
    exam: z.enum(EXAMS),
    claims_to_be: z.string().min(5),
    claimed_authority: z.string().min(2).nullable(),
    url: httpsUrl,
    found_via: z.string().min(3),
    publisher: z.string().min(2),
    publisher_kind: z.enum([
      "coaching_or_news_site",
      "personal_site",
      "school_or_school_network",
      "government_body_not_examining",
      "document_sharing_site",
    ]),
    official: z.literal(false),
    retrieved_on: isoDate,
    retrieval: z.enum(RETRIEVAL),
    http_status: z.number().int().nullable(),
    bytes: z.number().int().positive().nullable(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    server_last_modified: z.string().nullable(),
    pdf_metadata: z.string().nullable(),
    stored_copy: z
      .string()
      .regex(/^EIETP__[A-Za-z0-9_.-]+\.pdf$/, "a bare EIETP__ file name in the quarantine area")
      .nullable(),
    relation: z.enum(UNVERIFIED_RELATIONS),
    cross_checks: z.array(z.string().min(10)),
    assessment: z.enum(UNVERIFIED_ASSESSMENTS),
    licence: z.object({ status: z.enum(EXAM_LICENCE_STATUSES), basis: z.string().min(3) }).strict(),
    legal_review: z.literal(true),
    knowledge_layer: z.literal("excluded"),
    notes: z.string().nullable(),
  })
  .strict();

export const examSourceRegistrySchema = z
  .object({
    registry_version: z.literal(1),
    retrieved_on: isoDate,
    method: z.string().min(10),
    quarantine: z.string().min(10),
    documents: z.array(examDocumentSchema),
    gaps: z.array(examGapSchema),
    discrepancies: z.array(examDiscrepancySchema),
    third_party: z.array(thirdPartySchema),
    unverified_copies: z.array(unverifiedCopySchema).default([]),
  })
  .strict();

export type ExamSourceRegistry = z.infer<typeof examSourceRegistrySchema>;
export type ExamDocument = z.infer<typeof examDocumentSchema>;
export type UnverifiedCopy = z.infer<typeof unverifiedCopySchema>;

export interface ExamRegistryIssue {
  severity: "error" | "warning";
  id: string;
  message: string;
}

export function parseExamSourceRegistry(raw: unknown): ExamSourceRegistry {
  return examSourceRegistrySchema.parse(raw);
}

/** Cross-field checks the schema cannot express. Errors fail content:check. */
export function checkExamSourceRegistry(r: ExamSourceRegistry): ExamRegistryIssue[] {
  const issues: ExamRegistryIssue[] = [];
  const err = (i: string, message: string) => issues.push({ severity: "error", id: i, message });
  const ids = new Set<string>();
  for (const x of [...r.documents, ...r.gaps, ...r.discrepancies, ...r.unverified_copies]) {
    if (ids.has(x.id)) err(x.id, "duplicate id");
    ids.add(x.id);
  }
  const docIds = new Set(r.documents.map((d) => d.id));
  const hashes = new Map<string, string>();
  for (const d of r.documents) {
    const host = new URL(d.source_url).hostname;
    if (d.official && !(OFFICIAL_HOSTS as readonly string[]).includes(host))
      err(d.id, `official: true but ${host} is not an examining-authority host`);
    if (d.official && !d.legal_review)
      err(d.id, "official documents must carry legal_review: true");
    if (d.retrieval === "hashed") {
      if (!d.sha256 || !d.bytes) err(d.id, "hashed documents need sha256 and bytes");
      if (d.http_status !== 200) err(d.id, "hashed documents must have been served with HTTP 200");
      if (d.licence.status === "not_applicable")
        err(d.id, "an obtained document needs a licence status");
    } else {
      if (d.sha256 || d.stored_copy)
        err(d.id, "an unavailable document cannot have a hash or stored copy");
      if (d.version_status === "current") err(d.id, "an unavailable document cannot be current");
    }
    if (d.sha256) {
      const other = hashes.get(d.sha256);
      if (other) err(d.id, `same SHA-256 as ${other}: one file registered twice`);
      hashes.set(d.sha256, d.id);
    }
  }
  for (const x of r.discrepancies)
    for (const ref of x.documents) if (!docIds.has(ref)) err(x.id, `unknown document ${ref}`);
  for (const u of r.unverified_copies) {
    const host = new URL(u.url).hostname;
    if ((OFFICIAL_HOSTS as readonly string[]).includes(host))
      err(u.id, `${host} is an examining-authority host: register it under documents`);
    if (u.retrieval === "hashed") {
      if (!u.sha256 || !u.bytes) err(u.id, "hashed copies need sha256 and bytes");
      if (u.http_status !== 200) err(u.id, "hashed copies must have been served with HTTP 200");
    } else if (u.sha256 || u.stored_copy) {
      err(u.id, "an unavailable copy cannot have a hash or stored copy");
    }
    if (u.assessment === "consistent_with_cross_check" && u.cross_checks.length === 0)
      err(u.id, "a consistent assessment needs at least one recorded cross-check");
    if (u.relation === "prediction" && u.assessment !== "unreliable")
      err(u.id, "a prediction written before the official release is unreliable by definition");
    if (u.sha256) {
      const other = hashes.get(u.sha256);
      if (other) err(u.id, `same SHA-256 as ${other}: one file registered twice`);
      hashes.set(u.sha256, u.id);
    }
  }
  return issues;
}
