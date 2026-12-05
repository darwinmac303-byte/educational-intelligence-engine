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
  /** Front matter (contents, foreword) of a prescribed textbook. */
  "textbook_front_matter",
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
  /** NCERT: the curriculum authority whose textbooks CBSE prescribes for Class VIII. */
  "ncert.nic.in",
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

/**
 * The four source classes the owner asked to keep strictly apart
 * (2026-12-05). Each registry list holds exactly one or two of them:
 *
 * - official: `documents` (served now) and `archived_official` (no longer
 *   served, recovered from a web archive);
 * - verified_third_party / unverified_third_party: `unverified_copies`
 *   (a stored or hashed third-party file) and `third_party_catalogue`
 *   (a third-party source surveyed but not retrieved: always unverified);
 * - owner_supplied_awaiting_review: `owner_supplied`.
 *
 * "Verified" is narrow on purpose. It means only that the part named in
 * `verification.scope` was compared item by item with an official document
 * in this registry and every compared item agreed. It says nothing about
 * anything outside that scope (worked solutions, explanations, the rest of
 * a book), it is not educational validation, and it grants no use.
 */
export const SOURCE_CLASSES = [
  "official",
  "verified_third_party",
  "unverified_third_party",
  "owner_supplied_awaiting_review",
] as const;
export type SourceClass = (typeof SOURCE_CLASSES)[number];

export const VERIFICATION_SCOPES = [
  /** Final answers only, question by question; solutions are not covered. */
  "answer_key",
  /** The text of a syllabus, subject by subject, word for word. */
  "syllabus_text",
  /** Chapter titles and their order. */
  "chapter_list",
] as const;

export const verificationSchema = z
  .object({
    against: z.array(id).min(1),
    scope: z.enum(VERIFICATION_SCOPES),
    compared_on: isoDate,
    method: z.string().min(10),
    items_compared: z.number().int().positive(),
    items_agreeing: z.number().int().nonnegative(),
    differences: z.array(
      z
        .object({
          item: z.string().min(1),
          third_party: z.string().min(1),
          official: z.string().min(1),
          note: z.string().nullable(),
        })
        .strict(),
    ),
    /** What the comparison does NOT cover. Always stated. */
    not_covered: z.string().min(10),
  })
  .strict();
export type Verification = z.infer<typeof verificationSchema>;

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
      "coaching_institute",
      "edtech_platform",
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
    source_class: z
      .enum(["verified_third_party", "unverified_third_party"])
      .default("unverified_third_party"),
    verification: verificationSchema.nullable().default(null),
    licence: z.object({ status: z.enum(EXAM_LICENCE_STATUSES), basis: z.string().min(3) }).strict(),
    legal_review: z.literal(true),
    knowledge_layer: z.literal("excluded"),
    notes: z.string().nullable(),
  })
  .strict();

/**
 * Official documents that the authority no longer serves, recovered from a
 * public web archive (the Internet Archive's Wayback Machine). They are
 * kept apart from `documents`, which holds only what the authority serves
 * now, so an archived copy can never be mistaken for a current publication.
 *
 * Authenticity rests on the archive, not on the authority: the archive's
 * own content digest (base32 SHA-1 of the stored payload) must match the
 * bytes retrieved, the original URL must be on the authority's host, and
 * the capture must be complete. If any of that fails, the copy is
 * "unverified".
 */
export const archivedOfficialSchema = z
  .object({
    id,
    exam: z.enum(EXAMS),
    authority: z.string().min(3),
    official_status: z.literal("archived_official_no_longer_served"),
    document_type: z.enum(DOCUMENT_TYPES),
    title: z.string().min(3),
    version_label: z.string().min(3),
    subjects: z.array(z.string().regex(/^[a-z_]+$/)),
    academic_year: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .nullable(),
    exam_year: z.number().int().min(2000).max(2100).nullable(),
    original_url: httpsUrl,
    live_status_on_retrieval: z.number().int(),
    archive_url: z
      .string()
      .regex(
        /^https:\/\/web\.archive\.org\/web\/\d{14}id_\/https?:\/\/\S+$/,
        "a raw (id_) Wayback URL",
      ),
    archive_capture: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    archive_digest_sha1_base32: z.string().regex(/^[A-Z2-7]{32}$/),
    digest_matches_retrieved_bytes: z.boolean(),
    complete_file: z.boolean(),
    original_publication_date: z.string().nullable(),
    original_publication_date_basis: z.string().min(10),
    original_server_last_modified: z.string().nullable(),
    pdf_creation_date: z.string().nullable(),
    pdf_modification_date: z.string().nullable(),
    retrieved_on: isoDate,
    bytes: z.number().int().positive(),
    sha256,
    stored_copy: z
      .string()
      .regex(/^EIEARC__[A-Za-z0-9_.-]+\.pdf$/, "a bare EIEARC__ file name in the quarantine area")
      .nullable(),
    version_status: z.enum(["superseded", "last_known"]),
    authenticity: z.enum(["attributable_to_authority", "unverified"]),
    authenticity_basis: z.array(z.string().min(10)),
    licence: z
      .object({ status: z.enum(EXAM_LICENCE_STATUSES), basis: z.string().min(10) })
      .strict(),
    legal_review: z.literal(true),
    knowledge_layer: z.literal("excluded"),
    notes: z.string().nullable(),
  })
  .strict();

/** Kinds of material a third-party source offers. */
export const MATERIAL_KINDS = [
  "syllabus",
  "chapter_breakdown",
  "past_papers",
  "sample_papers",
  "solutions",
  "answer_keys",
  "question_bank",
  "formula_sheets",
  "explanations",
  "books",
] as const;

/**
 * How a third-party source can be reached. Only free_direct_download and
 * free_web_page were ever retrieved: EIE never fills a lead form, signs in,
 * sends a phone number or pays to get material (owner, 2026-12-05).
 */
export const ACCESS_MODES = [
  "free_direct_download",
  "free_web_page",
  "lead_form_required",
  "login_otp_required",
  "paid_only",
  "blocked_or_error",
  "not_found",
] as const;
const GATED: readonly string[] = ["lead_form_required", "login_otp_required", "paid_only"];

/**
 * Third-party sources surveyed (coaching institutes, publishers, edtech and
 * news sites). An entry records what the source offers and how it can be
 * reached; files actually hashed are in `unverified_copies` and linked by
 * id. Every entry is unverified_third_party: the survey verifies nothing.
 */
export const thirdPartyCatalogueSchema = z
  .object({
    id,
    provider: z.string().min(2),
    provider_kind: z.enum([
      "coaching_institute",
      "publisher",
      "edtech_platform",
      "news_or_aggregator",
      "document_sharing_site",
    ]),
    exams: z.array(z.enum(EXAMS)).min(1),
    url: httpsUrl,
    materials: z.array(z.enum(MATERIAL_KINDS)).min(1),
    access: z.enum(ACCESS_MODES),
    checked_on: isoDate,
    copyright_notice: z.string().min(3).nullable(),
    publication_date: z.string().nullable(),
    copies: z.array(id),
    findings: z.array(z.string().min(10)),
    source_class: z.literal("unverified_third_party"),
    licence: z.object({ status: z.enum(EXAM_LICENCE_STATUSES), basis: z.string().min(3) }).strict(),
    legal_review: z.literal(true),
    knowledge_layer: z.literal("excluded"),
  })
  .strict();

/**
 * Material the owner supplied by hand. It waits for review whatever it is:
 * a manual upload never becomes approved content or Knowledge Layer
 * material on its own. When its bytes equal a registered official
 * document, `identical_to` says so; the upload still keeps its own class.
 */
export const ownerSuppliedSchema = z
  .object({
    id,
    received_on: isoDate,
    received_via: z.string().min(5),
    file_ref: z.string().min(5),
    description: z.string().min(5),
    bytes: z.number().int().positive(),
    sha256,
    identical_to: id.nullable(),
    source_class: z.literal("owner_supplied_awaiting_review"),
    review_status: z.literal("awaiting_review"),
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
    archived_official: z.array(archivedOfficialSchema).default([]),
    third_party_catalogue: z.array(thirdPartyCatalogueSchema).default([]),
    owner_supplied: z.array(ownerSuppliedSchema).default([]),
  })
  .strict();

export type ExamSourceRegistry = z.infer<typeof examSourceRegistrySchema>;
export type ExamDocument = z.infer<typeof examDocumentSchema>;
export type UnverifiedCopy = z.infer<typeof unverifiedCopySchema>;
export type ArchivedOfficial = z.infer<typeof archivedOfficialSchema>;
export type ThirdPartyCatalogueEntry = z.infer<typeof thirdPartyCatalogueSchema>;
export type OwnerSupplied = z.infer<typeof ownerSuppliedSchema>;

/** Count of registry entries in each source class. */
export function countBySourceClass(r: ExamSourceRegistry): Record<SourceClass, number> {
  const out: Record<SourceClass, number> = {
    official: r.documents.length + r.archived_official.length,
    verified_third_party: 0,
    unverified_third_party: r.third_party_catalogue.length,
    owner_supplied_awaiting_review: r.owner_supplied.length,
  };
  for (const u of r.unverified_copies) out[u.source_class] += 1;
  return out;
}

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
  for (const x of [
    ...r.documents,
    ...r.gaps,
    ...r.discrepancies,
    ...r.unverified_copies,
    ...r.archived_official,
    ...r.third_party_catalogue,
    ...r.owner_supplied,
  ]) {
    if (ids.has(x.id)) err(x.id, "duplicate id");
    ids.add(x.id);
  }
  const docIds = new Set(r.documents.map((d) => d.id));
  const archivedIds = new Set(r.archived_official.map((a) => a.id));
  const copyIds = new Set(r.unverified_copies.map((u) => u.id));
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
    if (u.verification) {
      const v = u.verification;
      for (const ref of v.against)
        if (!docIds.has(ref) && !archivedIds.has(ref))
          err(u.id, `verification against ${ref}, which is not an official document here`);
      if (v.items_agreeing > v.items_compared) err(u.id, "more items agreeing than compared");
      if (v.items_agreeing + v.differences.length !== v.items_compared)
        err(u.id, "items_agreeing plus recorded differences must equal items_compared");
    }
    if (u.source_class === "verified_third_party") {
      if (!u.verification) err(u.id, "verified_third_party needs a recorded verification");
      else if (u.verification.differences.length > 0)
        err(u.id, "verified_third_party needs every compared item to agree");
      if (u.assessment !== "consistent_with_cross_check")
        err(u.id, "verified_third_party needs a consistent_with_cross_check assessment");
      if (u.retrieval !== "hashed") err(u.id, "only a hashed copy can be verified");
    }
    if (u.sha256) {
      const other = hashes.get(u.sha256);
      if (other) err(u.id, `same SHA-256 as ${other}: one file registered twice`);
      hashes.set(u.sha256, u.id);
    }
  }
  for (const a of r.archived_official) {
    const host = new URL(a.original_url).hostname;
    if (!(OFFICIAL_HOSTS as readonly string[]).includes(host))
      err(a.id, `original_url host ${host} is not an authority host`);
    if (!a.archive_url.endsWith(a.original_url.replace(/^https?:\/\//, "")))
      err(a.id, "archive_url does not point at original_url");
    const ts = a.archive_url.match(/\/web\/(\d{14})id_\//)?.[1] ?? "";
    const iso = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`;
    if (iso !== a.archive_capture)
      err(a.id, "archive_capture does not match the archive_url timestamp");
    if (a.live_status_on_retrieval === 200)
      err(a.id, "the authority still serves this URL: register the live file under documents");
    if (a.authenticity === "attributable_to_authority") {
      if (!a.digest_matches_retrieved_bytes)
        err(a.id, "attribution needs the archive digest to match the retrieved bytes");
      if (!a.complete_file) err(a.id, "attribution needs a complete capture");
      if (a.authenticity_basis.length === 0) err(a.id, "attribution needs a recorded basis");
    }
    if (a.stored_copy && !a.complete_file) err(a.id, "an incomplete capture is not stored");
    const other = hashes.get(a.sha256);
    if (other) err(a.id, `same SHA-256 as ${other}: one file registered twice`);
    hashes.set(a.sha256, a.id);
  }
  for (const c of r.third_party_catalogue) {
    const host = new URL(c.url).hostname;
    if ((OFFICIAL_HOSTS as readonly string[]).includes(host))
      err(c.id, `${host} is an examining-authority host: register it under documents`);
    for (const ref of c.copies)
      if (!copyIds.has(ref)) err(c.id, `unknown copy ${ref}: hashed files go in unverified_copies`);
    if (GATED.includes(c.access) && c.copies.length > 0)
      err(
        c.id,
        "nothing behind a form, login or paywall is retrieved: a gated source has no copies",
      );
  }
  const byHash = new Map(r.documents.filter((d) => d.sha256).map((d) => [d.sha256, d.id]));
  for (const o of r.owner_supplied) {
    const same = byHash.get(o.sha256) ?? null;
    if (o.identical_to !== same)
      err(
        o.id,
        same
          ? `bytes equal official document ${same}: set identical_to`
          : "identical_to names a document whose bytes differ",
      );
  }
  return issues;
}
