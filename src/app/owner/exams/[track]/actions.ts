"use server";

import { revalidatePath } from "next/cache";
import type { Result } from "@/lib/result";
import {
  adoptConfiguration,
  createConfigurationDraft,
  discardConfigurationDraft,
  publishConfiguration,
  retireConfiguration,
  saveConfigurationDraft,
  setTrackStatus,
} from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import type { ActionState } from "../../action-state";

// Server actions for /owner/exams/[track] (ADR-033). Each one is a thin
// wrapper: the service checks exams.configure, validates, and the database
// checks and audits again.

const text = (fd: FormData, key: string) => fd.get(key)?.toString() ?? "";
const all = (fd: FormData, key: string) => fd.getAll(key).map((v) => v.toString());

function answer(track: string, result: Result<unknown>, done: string): ActionState {
  if (!result.ok) return { tone: "error", message: result.error.message };
  revalidatePath(`/owner/exams/${encodeURIComponent(track)}`);
  revalidatePath("/owner/exams");
  return { tone: "info", message: done };
}

export async function createDraftAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const track = text(fd, "track");
  const from = text(fd, "from");
  const client = await createUserClient();
  return answer(
    track,
    await createConfigurationDraft(client, track, from || null),
    "Draft created.",
  );
}

export async function saveDraftAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const track = text(fd, "track");
  const client = await createUserClient();
  const result = await saveConfigurationDraft(client, text(fd, "id"), {
    classLevels: all(fd, "classLevels"),
    questionFormats: all(fd, "questionFormats"),
    syllabusVersion: text(fd, "syllabusVersion"),
    markingSchemes: all(fd, "markingSchemes"),
    numericDecimalPlaces: text(fd, "numericDecimalPlaces"),
    integerMin: text(fd, "integerMin"),
    integerMax: text(fd, "integerMax"),
    notes: text(fd, "notes"),
  });
  return answer(track, result, "Draft saved.");
}

export async function discardDraftAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  return answer(
    text(fd, "track"),
    await discardConfigurationDraft(client, text(fd, "id")),
    "Draft discarded.",
  );
}

export async function publishAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  return answer(
    text(fd, "track"),
    await publishConfiguration(client, text(fd, "id")),
    "Published. It is not in use until you put it into use.",
  );
}

export async function adoptAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  return answer(
    text(fd, "track"),
    await adoptConfiguration(client, text(fd, "id")),
    "This version is now the track's configuration of record. The track's status has not changed.",
  );
}

export async function retireAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await createUserClient();
  return answer(
    text(fd, "track"),
    await retireConfiguration(client, text(fd, "id")),
    "Version retired.",
  );
}

export async function statusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const track = text(fd, "track");
  const client = await createUserClient();
  const result = await setTrackStatus(client, track, {
    status: text(fd, "status"),
    reason: text(fd, "reason"),
  });
  return answer(track, result, "Track status changed.");
}
