import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { err, ok, type Result } from "@/lib/result";
import { can, requireStaff, type Access } from "@/server/authz";
import { log } from "@/server/log";
import type { Json } from "@/lib/database.types";
import type { UserClient } from "@/server/supabase/types";
import {
  classifySchema,
  closeSchema,
  intakeSourceSchema,
  materialSegmentSchema,
  materialUploadDetailSchema,
  materialUploadSchema,
  reviewSchema,
  MAX_UPLOAD_BYTES,
  uploadIdSchema,
  uploadMetaSchema,
  type IntakeSource,
  type MaterialSegment,
  type MaterialUpload,
  type MaterialUploadDetail,
} from "./schemas";
import { EXTENSION, safeFilename, sniffIntakeMime } from "./sniff";
import { EXTRACTOR, segmentPages } from "@/server/content/pipeline";
import { extractPdf, extractText, type RawExtraction } from "@/server/content/extract/tools";

/**
 * Manual material intake (PF-4, first slice). Uploading records a file and
 * its claimed provenance; it never approves anything and never writes to the
 * Knowledge Layer. Every database call is a security-definer function that
 * checks the permission again.
 */

type RpcError = { code?: string; message: string };

const OWN_MESSAGES = new Set([
  "Someone other than the uploader must record a verified third-party comparison",
  "A withdrawn or rejected upload cannot be classified",
  "Only the uploader or a classifier can withdraw an upload",
  "Only a reviewer can reject an upload",
  "A withdrawn or rejected upload stays closed",
  "That source has no active licence that permits storing material; the upload stays awaiting rights",
  "That source no longer permits storing material",
  "Only a content admin can record an extraction",
  "The uploader cannot review their own upload",
  "The project owner is not one of the independent reviewers",
  "You have already recorded a decision on this upload",
  "The person who recorded the extraction cannot review it",
]);

function mapError(fn: string, error: RpcError): Result<never> {
  switch (error.code) {
    case "42501":
      return err(
        "forbidden",
        OWN_MESSAGES.has(error.message) ? error.message : "You do not have access to this.",
      );
    case "22023":
      return err("invalid_input", error.message);
    case "P0002":
      return err("not_found", "Not found. Reload the page and try again.");
    case "23505":
      return err("conflict", "This file is already on record.");
    default:
      log("error", "intake.rpc_failed", { fn, code: error.code });
      return err("internal", "Could not complete this. Try again.");
  }
}

export type UploadOutcome = { readonly id: string; readonly duplicate: boolean };
export type UploadStart =
  | { readonly kind: "duplicate"; readonly id: string }
  | { readonly kind: "upload"; readonly path: string; readonly signedUrl: string };

const SHA256 = /^[0-9a-f]{64}$/;
const PATH = /^([0-9a-f]{64})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Intake is open to anyone holding one of these (mirrors private.can_see_intake()). */
const INTAKE_PERMISSIONS = [
  "uploads.create",
  "uploads.classify",
  "uploads.review",
  "rights.manage",
] as const;

export function canSeeIntake(access: Access): boolean {
  return INTAKE_PERMISSIONS.some((p) => can(access, p));
}

async function requireIntakeStaff(client: UserClient): Promise<Result<true>> {
  const staff = await requireStaff(client, "admin.access");
  if (!staff.ok) return staff;
  return canSeeIntake(staff.value.access)
    ? ok(true)
    : err("forbidden", "You do not have access to this.");
}

async function sha256Of(bytes: Uint8Array): Promise<string> {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Step 1 of an upload. The browser hashes the file and sends the hash and
 * size; a file already on record is not uploaded again. Otherwise the
 * browser gets a one-time signed URL and sends the bytes straight to the
 * private bucket (no large body passes through the app server). The hash is
 * only a claim here: finishUpload() recomputes it from the stored bytes.
 */
export async function startUpload(
  client: UserClient,
  claimedSha256: string,
  size: number,
): Promise<Result<UploadStart>> {
  const sha = claimedSha256.toLowerCase();
  if (!SHA256.test(sha)) return err("invalid_input", "The file could not be read.");
  if (!Number.isInteger(size) || size <= 0) return err("invalid_input", "Choose a file.");
  if (size > MAX_UPLOAD_BYTES) return err("invalid_input", "Files can be at most 50 MB.");
  const staff = await requireStaff(client, "uploads.create");
  if (!staff.ok) return staff;

  const existing = await client.rpc("material_upload_by_sha", { p_sha256: sha });
  if (existing.error) return mapError("material_upload_by_sha", existing.error);
  if (existing.data) {
    // Someone calling the database directly could record junk under a real
    // file's hash. Check the record's own bytes before trusting it.
    const record = await getMaterialUpload(client, existing.data);
    if (!record.ok) return record;
    const stored = await client.storage.from("intake").download(record.value.storage_path);
    if (stored.error) return err("internal", "Could not check the existing record. Try again.");
    const actual = await sha256Of(new Uint8Array(await stored.data.arrayBuffer()));
    if (actual !== record.value.sha256) {
      log("warn", "intake.hash_mismatch", { upload: existing.data });
      return err(
        "conflict",
        "A record claims this file's hash but its stored file differs. Ask a reviewer to reject that record, then upload again.",
      );
    }
    return ok({ kind: "duplicate", id: existing.data });
  }

  const path = `${sha}/${randomUUID()}`;
  const signed = await client.storage.from("intake").createSignedUploadUrl(path);
  if (signed.error) {
    log("error", "intake.signed_upload_failed", { message: signed.error.message });
    return err("internal", "Could not start the upload. Try again.");
  }
  return ok({ kind: "upload", path, signedUrl: signed.data.signedUrl });
}

/**
 * Step 2: reads the stored bytes back, decides the type from them, checks the
 * hash in the name, and records the file. A failure here leaves the object in
 * the bucket (there is no delete path for clients); it is logged, never
 * recorded as material.
 */
export async function finishUpload(
  client: UserClient,
  path: string,
  originalName: string,
  raw: unknown,
): Promise<Result<UploadOutcome>> {
  const match = PATH.exec(path);
  if (!match) return err("invalid_input", "The upload could not be found.");
  const meta = uploadMetaSchema.safeParse(raw);
  if (!meta.success)
    return err("invalid_input", meta.error.issues[0]?.message ?? "Check the details.");
  const staff = await requireStaff(client, "uploads.create");
  if (!staff.ok) return staff;

  const stored = await client.storage.from("intake").download(path);
  if (stored.error) return err("invalid_input", "The upload could not be found. Try again.");
  const bytes = new Uint8Array(await stored.data.arrayBuffer());
  const orphan = (reason: string) => log("warn", "intake.orphaned_object", { path, reason });
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
    orphan("size");
    return err("invalid_input", "Files can be at most 50 MB.");
  }
  const filename = safeFilename(originalName);
  const mime = sniffIntakeMime(bytes, filename);
  if (!mime) {
    orphan("type");
    return err("invalid_input", "Only PDF, plain-text and Markdown files are accepted.");
  }
  const sha = await sha256Of(bytes);
  if (sha !== match[1]) {
    orphan("hash");
    return err("invalid_input", "The file changed during upload. Try again.");
  }
  const v = meta.data;
  const { data, error } = await client.rpc("register_material_upload", {
    p_storage_path: path,
    p_sha256: sha,
    p_size_bytes: bytes.byteLength,
    p_mime_type: mime,
    p_original_filename: filename,
    p_provenance: v.provenance,
    p_claimed_source: v.claimedSource,
    ...(v.publicationDate ? { p_publication_date: v.publicationDate } : {}),
    p_claimed_licence: v.claimedLicence,
  });
  if (error?.code === "23505") {
    // Another upload of the same bytes won the race.
    orphan("duplicate");
    const existing = await client.rpc("material_upload_by_sha", { p_sha256: sha });
    if (existing.data) return ok({ id: existing.data, duplicate: true });
  }
  if (error) {
    orphan(error.code ?? "register");
    return mapError("register_material_upload", error);
  }
  return ok({ id: data, duplicate: false });
}

export async function listMaterialUploads(client: UserClient): Promise<Result<MaterialUpload[]>> {
  const staff = await requireIntakeStaff(client);
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_material_uploads", { p_limit: 100 });
  if (error) return mapError("admin_material_uploads", error);
  const parsed = materialUploadSchema.array().safeParse(data);
  if (!parsed.success) {
    log("error", "intake.shape", { fn: "admin_material_uploads" });
    return err("internal", "Could not load the library.");
  }
  return ok(parsed.data);
}

export async function getMaterialUpload(
  client: UserClient,
  id: string,
): Promise<Result<MaterialUploadDetail>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  const staff = await requireIntakeStaff(client);
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_material_upload", { p_upload: id });
  if (error) return mapError("admin_material_upload", error);
  const parsed = materialUploadDetailSchema.safeParse(data);
  if (!parsed.success) {
    log("error", "intake.shape", { fn: "admin_material_upload" });
    return err("internal", "Could not load this upload.");
  }
  return ok(parsed.data);
}

/** A short-lived link for staff to open the stored file. */
export async function materialDownloadUrl(client: UserClient, id: string): Promise<Result<string>> {
  const upload = await getMaterialUpload(client, id);
  if (!upload.ok) return upload;
  const { data, error } = await client.storage
    .from("intake")
    .createSignedUrl(upload.value.storage_path, 60, { download: upload.value.original_filename });
  if (error) {
    log("error", "intake.signed_url_failed", { message: error.message });
    return err("internal", "Could not open the file.");
  }
  return ok(data.signedUrl);
}

export async function classifyMaterialUpload(
  client: UserClient,
  id: string,
  raw: unknown,
): Promise<Result<number>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  const parsed = classifySchema.safeParse(raw);
  if (!parsed.success)
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the values.");
  const staff = await requireStaff(client, "uploads.classify");
  if (!staff.ok) return staff;
  const v = parsed.data;
  const { data, error } = await client.rpc("classify_material_upload", {
    p_upload: id,
    p_provenance: v.provenance,
    p_curriculum_kind: v.curriculumKind,
    p_material_type: v.materialType,
    p_track_codes: v.trackCodes,
    p_class_levels: v.classLevels,
    p_subject_codes: v.subjectCodes,
    p_verification_evidence: v.verificationEvidence,
    p_verified_against: v.verifiedAgainst,
    p_notes: v.notes,
  });
  if (error) return mapError("classify_material_upload", error);
  return ok(data);
}

export async function closeMaterialUpload(
  client: UserClient,
  id: string,
  raw: unknown,
): Promise<Result<null>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  const parsed = closeSchema.safeParse(raw);
  if (!parsed.success)
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the values.");
  const staff = await requireIntakeStaff(client);
  if (!staff.ok) return staff;
  const { error } = await client.rpc("close_material_upload", {
    p_upload: id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  });
  if (error) return mapError("close_material_upload", error);
  return ok(null);
}

// ---------------------------------------------------------------------------
// Rights (PF-4 step 3) and extraction (steps 4–5)
// ---------------------------------------------------------------------------

/** Sources a rights manager can link an upload to. */
export async function listIntakeSources(client: UserClient): Promise<Result<IntakeSource[]>> {
  const staff = await requireStaff(client, "rights.manage");
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_intake_sources");
  if (error) return mapError("admin_intake_sources", error);
  const parsed = intakeSourceSchema.array().safeParse(data);
  if (!parsed.success) {
    log("error", "intake.shape", { fn: "admin_intake_sources" });
    return err("internal", "Could not load the sources.");
  }
  return ok(parsed.data);
}

/**
 * Links a classified upload to a registered source. The database accepts it
 * only when an active licence on that source permits storing material;
 * otherwise the upload stays awaiting rights. No licence is created here.
 */
export async function recordMaterialRights(
  client: UserClient,
  id: string,
  sourceId: string,
): Promise<Result<null>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  if (!uploadIdSchema.safeParse(sourceId).success) return err("invalid_input", "Choose a source.");
  const staff = await requireStaff(client, "rights.manage");
  if (!staff.ok) return staff;
  const { error } = await client.rpc("record_material_rights", {
    p_upload: id,
    p_source: sourceId,
  });
  if (error) return mapError("record_material_rights", error);
  return ok(null);
}

/** Plain data for a jsonb parameter (drops undefined, keeps only JSON values). */
const toJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;

export type ExtractionOutcome = {
  readonly status: "extracted" | "needs_ocr" | "failed";
  readonly segments: number;
  readonly exactDuplicates: number;
};

/** Extraction writes stored source text: content admins only (mirrors the database). */
export function canExtract(access: Access): boolean {
  return can(access, "uploads.classify") && can(access, "curriculum.manage");
}

/** What an extraction produced, ready for record_material_extraction. */
export function extractionRecord(
  raw: RawExtraction,
  subjects: readonly string[],
): {
  status: "extracted" | "needs_ocr" | "failed";
  pageCount: number;
  needsOcr: number[];
  segments: {
    ordinal: number;
    kind: string;
    content: string;
    page_start: number;
    page_end: number;
    chapter_label: string | null;
    metadata: Record<string, unknown>;
  }[];
} {
  const { segments } = segmentPages(raw, { subjects });
  return {
    // No segments: a scanned PDF needs OCR; a text file simply had no text.
    status: segments.length > 0 ? "extracted" : raw.needsOcr.length > 0 ? "needs_ocr" : "failed",
    pageCount: raw.pages.length,
    needsOcr: [...raw.needsOcr],
    segments: segments.map((s) => ({
      ordinal: s.ordinal,
      kind: s.kind,
      content: s.content,
      page_start: s.pageStart,
      page_end: s.pageEnd,
      chapter_label: s.chapterLabel,
      metadata: s.sectionLabel ? { ...s.metadata, sectionLabel: s.sectionLabel } : s.metadata,
    })),
  };
}

/**
 * Extracts the text of an upload whose rights are recorded, with the
 * existing open-source pipeline (Poppler for PDFs; no OCR in the app: pages
 * without a text layer are recorded as needing OCR). Every attempt is
 * recorded as a run, including failures. Segments are text for review only:
 * they are not approved and cannot be used until the upload is reviewed.
 */
export async function extractMaterialUpload(
  client: UserClient,
  id: string,
): Promise<Result<ExtractionOutcome>> {
  const upload = await getMaterialUpload(client, id);
  if (!upload.ok) return upload;
  const staff = await requireStaff(client, "uploads.classify");
  if (!staff.ok) return staff;
  if (!canExtract(staff.value.access)) return err("forbidden", "You do not have access to this.");
  const u = upload.value;
  if (u.intake_status !== "rights_recorded") {
    return err("invalid_input", "Record the rights first. An upload is extracted once.");
  }
  const stored = await client.storage.from("intake").download(u.storage_path);
  if (stored.error) return err("internal", "Could not read the stored file. Try again.");
  const bytes = new Uint8Array(await stored.data.arrayBuffer());
  if ((await sha256Of(bytes)) !== u.sha256) {
    log("warn", "intake.hash_mismatch", { upload: id });
    return err(
      "conflict",
      "The stored file does not match its record. Ask a reviewer to reject it.",
    );
  }

  const extractor = { ...EXTRACTOR, ocr: false };
  const dir = mkdtempSync(join(tmpdir(), "eie-intake-"));
  let record: ReturnType<typeof extractionRecord> | null = null;
  let tools: RawExtraction["tools"] = [];
  try {
    const ext = EXTENSION[u.mime_type as keyof typeof EXTENSION] ?? "bin";
    const path = join(dir, `file.${ext}`);
    writeFileSync(path, bytes);
    const raw =
      u.mime_type === "application/pdf" ? extractPdf(path, { ocr: false }) : extractText(path);
    tools = raw.tools;
    record = extractionRecord(raw, u.classification?.subject_codes ?? []);
  } catch (e) {
    log("warn", "intake.extract_failed", { upload: id, name: e instanceof Error ? e.name : "" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const params = record
    ? {
        p_upload: id,
        p_status: record.status,
        p_extractor: toJson({ ...extractor, tools }),
        p_page_count: record.pageCount,
        p_needs_ocr_pages: record.needsOcr,
        p_segments: toJson(record.status === "extracted" ? record.segments : []),
        ...(record.status === "failed" ? { p_error: "No text was found in the file." } : {}),
      }
    : {
        p_upload: id,
        p_status: "failed" as const,
        p_extractor: extractor,
        p_page_count: 0,
        p_needs_ocr_pages: [],
        p_segments: [],
        p_error:
          "The text could not be extracted on this server (extraction tools missing or the file is unreadable).",
      };
  const { data, error } = await client.rpc("record_material_extraction", params);
  if (
    error &&
    params.p_status === "extracted" &&
    (error.code === "22023" || error.code === "23505")
  ) {
    // The database refused what extraction produced (too many or too long
    // segments, or the file is already stored). Record that as a failed run
    // so every attempt is on record, and report the reason.
    const reason =
      error.code === "23505"
        ? "This file is already stored as a document by another route."
        : `The extraction was refused: ${error.message}`.slice(0, 480);
    const failed = await client.rpc("record_material_extraction", {
      p_upload: id,
      p_status: "failed",
      p_extractor: toJson({ ...extractor, tools }),
      p_page_count: params.p_page_count,
      p_needs_ocr_pages: params.p_needs_ocr_pages,
      p_segments: [],
      p_error: reason,
    });
    if (failed.error) return mapError("record_material_extraction", failed.error);
    return ok({ status: "failed", segments: 0, exactDuplicates: 0 });
  }
  if (error) return mapError("record_material_extraction", error);
  const result = data as { segments?: number; exact_duplicates?: number } | null;
  return ok({
    status: params.p_status,
    segments: result?.segments ?? 0,
    exactDuplicates: result?.exact_duplicates ?? 0,
  });
}

export async function listMaterialSegments(
  client: UserClient,
  id: string,
  after = -1,
): Promise<Result<MaterialSegment[]>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  const staff = await requireIntakeStaff(client);
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("admin_material_segments", {
    p_upload: id,
    p_after: Math.max(-1, Math.trunc(after)),
    p_limit: 100,
  });
  if (error) return mapError("admin_material_segments", error);
  const parsed = materialSegmentSchema.array().safeParse(data);
  if (!parsed.success) {
    log("error", "intake.shape", { fn: "admin_material_segments" });
    return err("internal", "Could not load the segments.");
  }
  return ok(parsed.data);
}

// ---------------------------------------------------------------------------
// Review (PF-4 step 6): two independent approvals of the exact version
// ---------------------------------------------------------------------------

export type ReviewOutcome = {
  readonly status: "in_review" | "reviewed" | "rejected";
  readonly approvals: number;
};

/**
 * Records one reviewer's decision on the extracted version they saw (its
 * hash). Two approvals from people other than the uploader and the owner
 * mark the upload reviewed, which makes its segments available only for the
 * uses their licence permits. It never touches the Knowledge Layer.
 */
export async function reviewMaterialUpload(
  client: UserClient,
  id: string,
  raw: unknown,
): Promise<Result<ReviewOutcome>> {
  if (!uploadIdSchema.safeParse(id).success) return err("not_found", "Unknown upload.");
  const parsed = reviewSchema.safeParse(raw);
  if (!parsed.success)
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Check the values.");
  const staff = await requireStaff(client, "uploads.review");
  if (!staff.ok) return staff;
  const { data, error } = await client.rpc("review_material_upload", {
    p_upload: id,
    p_version_hash: parsed.data.versionHash,
    p_decision: parsed.data.decision,
    p_notes: parsed.data.notes,
  });
  if (error) return mapError("review_material_upload", error);
  const out = data as { status?: string; approvals?: number } | null;
  const status =
    out?.status === "reviewed" || out?.status === "rejected" ? out.status : "in_review";
  return ok({ status, approvals: out?.approvals ?? 0 });
}
