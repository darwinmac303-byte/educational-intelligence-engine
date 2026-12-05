"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  classifyMaterialUpload,
  closeMaterialUpload,
  materialDownloadUrl,
  uploadMaterial,
} from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import type { ActionState } from "../action-state";

// Thin wrappers (PF-4): the intake service checks permissions and validates;
// the database checks and audits again.

const text = (fd: FormData, key: string) => fd.get(key)?.toString() ?? "";
const all = (fd: FormData, key: string) => fd.getAll(key).map((v) => v.toString());

export async function uploadAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const file = fd.get("file");
  if (!(file instanceof File)) return { tone: "error", message: "Choose a file." };
  const client = await createUserClient();
  const result = await uploadMaterial(client, file, {
    provenance: text(fd, "provenance"),
    claimedSource: text(fd, "claimedSource"),
    publicationDate: text(fd, "publicationDate"),
    claimedLicence: text(fd, "claimedLicence"),
  });
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath("/admin/library");
  redirect(`/admin/library/${result.value.id}${result.value.duplicate ? "?duplicate=1" : ""}`);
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
    notes: text(fd, "notes"),
  });
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/admin/library/${id}`);
  revalidatePath("/admin/library");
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
  revalidatePath(`/admin/library/${id}`);
  revalidatePath("/admin/library");
  return { tone: "info", message: "Closed." };
}

export async function downloadAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  const result = await materialDownloadUrl(client, text(fd, "id"));
  if (!result.ok) return { tone: "error", message: result.error.message };
  redirect(result.value);
}
