import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { err, ok, type Result } from "@/lib/result";
import { requireStaff } from "@/server/authz";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import {
  classifySchema,
  closeSchema,
  materialUploadDetailSchema,
  materialUploadSchema,
  MAX_UPLOAD_BYTES,
  uploadIdSchema,
  uploadMetaSchema,
  type MaterialUpload,
  type MaterialUploadDetail,
} from "./schemas";
import { EXTENSION, safeFilename, sniffIntakeMime } from "./sniff";

/**
 * Manual material intake (PF-4, first slice). Uploading records a file and
 * its claimed provenance; it never approves anything and never writes to the
 * Knowledge Layer. Every database call is a security-definer function that
 * checks the permission again.
 */

type RpcError = { code?: string; message: string };

const OWN_MESSAGES = new Set([
  "A withdrawn or rejected upload cannot be classified",
  "Only the uploader or a classifier can withdraw an upload",
  "Only a reviewer can reject an upload",
  "A withdrawn or rejected upload stays closed",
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
      return err("conflict", "This file has already been uploaded.");
    default:
      log("error", "intake.rpc_failed", { fn, code: error.code });
      return err("internal", "Could not complete this. Try again.");
  }
}

export type UploadOutcome = { readonly id: string; readonly duplicate: boolean };

/** Stores a file in the private intake bucket and records it. */
export async function uploadMaterial(
  client: UserClient,
  file: File,
  raw: unknown,
): Promise<Result<UploadOutcome>> {
  const meta = uploadMetaSchema.safeParse(raw);
  if (!meta.success)
    return err("invalid_input", meta.error.issues[0]?.message ?? "Check the details.");
  if (file.size === 0) return err("invalid_input", "Choose a file.");
  if (file.size > MAX_UPLOAD_BYTES) return err("invalid_input", "Files can be at most 50 MB.");
  const staff = await requireStaff(client, "uploads.create");
  if (!staff.ok) return staff;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const filename = safeFilename(file.name);
  const mime = sniffIntakeMime(bytes, filename);
  if (!mime) return err("invalid_input", "Only PDF, plain-text and Markdown files are accepted.");
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const existing = await client.rpc("material_upload_by_sha", { p_sha256: sha256 });
  if (existing.error) return mapError("material_upload_by_sha", existing.error);
  if (existing.data) return ok({ id: existing.data, duplicate: true });

  const path = `${sha256}/${randomUUID()}.${EXTENSION[mime]}`;
  const stored = await client.storage
    .from("intake")
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (stored.error) {
    log("error", "intake.storage_failed", { message: stored.error.message });
    return err("internal", "Could not store the file. Try again.");
  }
  const v = meta.data;
  const { data, error } = await client.rpc("register_material_upload", {
    p_storage_path: path,
    p_sha256: sha256,
    p_size_bytes: bytes.byteLength,
    p_mime_type: mime,
    p_original_filename: filename,
    p_provenance: v.provenance,
    p_claimed_source: v.claimedSource,
    ...(v.publicationDate ? { p_publication_date: v.publicationDate } : {}),
    p_claimed_licence: v.claimedLicence,
  });
  if (error) return mapError("register_material_upload", error);
  return ok({ id: data, duplicate: false });
}

export async function listMaterialUploads(client: UserClient): Promise<Result<MaterialUpload[]>> {
  const staff = await requireStaff(client, "uploads.create");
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
  const staff = await requireStaff(client, "uploads.create");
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
  const staff = await requireStaff(client, "uploads.create");
  if (!staff.ok) return staff;
  const { error } = await client.rpc("close_material_upload", {
    p_upload: id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  });
  if (error) return mapError("close_material_upload", error);
  return ok(null);
}
