import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { notFound, redirect } from "next/navigation";
import manifestJson from "../../../content/study-notes/jee/manifest.json";
import { err, ok, type Result } from "@/lib/result";
import { notesAccessFor, studyNotesPreviewEnabled } from "@/lib/study-notes/access";
import {
  studyNotesManifestSchema,
  type StudyNotesManifest,
  type StudyNotesSubject,
  type StudySubjectCode,
} from "@/lib/study-notes/manifest";
import { APPENDIX_SLUG, downloadName, isStudySubject } from "@/lib/study-notes/navigation";
import { log } from "@/server/log";
import { loadStudentSession, requireStudent, type StudentSession } from "@/server/student/context";

/**
 * JEE short notes: chapter PDFs listed in content/study-notes/jee/manifest.json
 * (built by scripts/build-study-notes.ts). The PDFs are served only through
 * GET /api/v1/study-notes/{subject}/{slug}/file to a signed-in, active
 * student with a JEE enrolment, while the preview flag is on. Nothing here
 * labels the notes as reviewed: they are AI-drafted with no human approval.
 */

const COLLECTION_DIR = join(process.cwd(), "content", "study-notes", "jee");

let parsed: StudyNotesManifest | undefined;

/** The validated manifest (parsed once; a malformed manifest fails loudly). */
export function studyNotesManifest(): StudyNotesManifest {
  parsed ??= studyNotesManifestSchema.parse(manifestJson);
  return parsed;
}

export function studyNotesEnabled(): boolean {
  return studyNotesPreviewEnabled(process.env);
}

export function findSubject(code: string): StudyNotesSubject | null {
  if (!isStudySubject(code)) return null;
  return studyNotesManifest().subjects.find((s) => s.code === code) ?? null;
}

/**
 * For pages: the student session when the notes are open to them. A
 * disabled preview is a 404; no session goes to sign-in; a student without
 * a JEE enrolment gets `allowed: false` so the page can say why.
 */
export async function requireNotesReader(
  path: string,
): Promise<{ session: StudentSession; allowed: boolean }> {
  if (!studyNotesEnabled()) notFound();
  const session = await requireStudent(path);
  return { session, allowed: notesAccessFor(session.contexts).allowed };
}

/** Deeper pages send a student without a JEE enrolment back to the study hub, which explains. */
export async function requireNotesAccess(path: string): Promise<StudentSession> {
  const { session, allowed } = await requireNotesReader(path);
  if (!allowed) redirect("/study");
  return session;
}

export type NotesFile = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly filename: string;
};

/**
 * A chapter PDF (or the subject's review appendix) for the signed-in
 * student. Only files named in the manifest are ever read, and the bytes
 * must match the manifest's SHA-256 (a broken storage reference is an
 * internal error, never a partial file).
 */
export async function getNotesFile(subjectCode: string, slug: string): Promise<Result<NotesFile>> {
  if (!studyNotesEnabled()) return err("not_found", "Not found.");
  const session = await loadStudentSession();
  if (!session) return err("unauthenticated", "Sign in to read the notes.");
  if (session.blocked) return err("forbidden", "This account cannot open notes.");
  if (!notesAccessFor(session.contexts).allowed)
    return err("forbidden", "These notes are for JEE Main and JEE Advanced students.");

  const subject = findSubject(subjectCode);
  if (!subject) return err("not_found", "No such subject.");
  const entry =
    slug === APPENDIX_SLUG ? subject.appendix : subject.chapters.find((c) => c.slug === slug);
  if (!entry) return err("not_found", "No such chapter.");

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await readFile(join(COLLECTION_DIR, entry.file)));
  } catch {
    log("error", "study_notes.file_missing", { file: entry.file });
    return err("internal", "These notes could not be loaded.");
  }
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== entry.sha256 || bytes.byteLength !== entry.bytes) {
    log("error", "study_notes.file_mismatch", { file: entry.file });
    return err("internal", "These notes could not be loaded.");
  }
  return ok({ bytes, filename: downloadName(subject.name, entry.file) });
}

export type { StudySubjectCode };
