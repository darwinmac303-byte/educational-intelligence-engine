"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  classifyMaterialUpload,
  closeMaterialUpload,
  extractMaterialUpload,
  finishUpload,
  materialDownloadUrl,
  recordMaterialRights,
  reviewMaterialUpload,
  startUpload,
  type UploadStart,
} from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import type { ActionState } from "../action-state";

// Thin wrappers (PF-4): the intake service checks permissions and validates;
// the database checks and audits again.

const text = (fd: FormData, key: string) => fd.get(key)?.toString() ?? "";
const all = (fd: FormData, key: string) => fd.getAll(key).map((v) => v.toString());

type Answer<T> = { ok: true; value: T } | { ok: false; message: string };

/** Upload step 1: is this file already on record, and if not, where to send it. */
export async function startUploadAction(
  sha256: string,
  size: number,
): Promise<Answer<UploadStart>> {
  const client = await createUserClient();
  const result = await startUpload(client, String(sha256), Number(size));
  return result.ok
    ? { ok: true, value: result.value }
    : { ok: false, message: result.error.message };
}

/** Upload step 2: verify the stored bytes and record the file. */
export async function finishUploadAction(
  path: string,
  filename: string,
  meta: Record<string, string>,
): Promise<Answer<{ id: string; duplicate: boolean }>> {
  const client = await createUserClient();
  const result = await finishUpload(client, String(path), String(filename), meta);
  if (!result.ok) return { ok: false, message: result.error.message };
  revalidatePath("/owner/library");
  return { ok: true, value: result.value };
}

export async function classifyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  const client = await createUserClient();
  const result = await classifyMaterialUpload(client, id, {
    provenance: text(fd, "provenance"),
    curriculumKind: text(fd, "curriculumKind"),
    materialType: text(fd, "materialType"),
    trackCodes: all(fd, "trackCodes"),
    classLevels: all(fd, "classLevels"),
    subjectCodes: all(fd, "subjectCodes"),
    verificationEvidence: text(fd, "verificationEvidence"),
    verifiedAgainst: text(fd, "verifiedAgainst"),
    notes: text(fd, "notes"),
  });
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/library/${id}`);
  revalidatePath("/owner/library");
  return { tone: "info", message: `Saved as classification version ${result.value}.` };
}

export async function closeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  const client = await createUserClient();
  const result = await closeMaterialUpload(client, id, {
    status: text(fd, "status"),
    reason: text(fd, "reason"),
  });
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/library/${id}`);
  revalidatePath("/owner/library");
  return { tone: "info", message: "Closed." };
}

export async function downloadAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  const result = await materialDownloadUrl(client, text(fd, "id"));
  if (!result.ok) return { tone: "error", message: result.error.message };
  redirect(result.value);
}

export async function rightsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  const client = await createUserClient();
  const result = await recordMaterialRights(client, id, text(fd, "sourceId"));
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/library/${id}`);
  revalidatePath("/owner/library");
  return { tone: "info", message: "Rights recorded." };
}

const RUN_TEXT = {
  extracted: "Extracted",
  needs_ocr: "No text layer found; the pages need OCR",
  failed: "Extraction failed on this server",
} as const;

export async function extractAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  const client = await createUserClient();
  const result = await extractMaterialUpload(client, id);
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/library/${id}`);
  revalidatePath("/owner/library");
  const r = result.value;
  return {
    tone: r.status === "extracted" ? "info" : "error",
    message:
      r.status === "extracted"
        ? `${RUN_TEXT.extracted}: ${r.segments} segments, ${r.exactDuplicates} exact duplicates elsewhere.`
        : `${RUN_TEXT[r.status]}. The run is recorded.`,
  };
}

export async function reviewAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  const client = await createUserClient();
  const result = await reviewMaterialUpload(client, id, {
    versionHash: text(fd, "versionHash"),
    decision: text(fd, "decision"),
    notes: text(fd, "notes"),
  });
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/library/${id}`);
  revalidatePath("/owner/library");
  const r = result.value;
  return {
    tone: "info",
    message:
      r.status === "reviewed"
        ? "Recorded. Two independent approvals: the upload is reviewed."
        : r.status === "rejected"
          ? "Recorded. The upload is rejected."
          : `Recorded. ${r.approvals} of 2 independent approvals.`,
  };
}
