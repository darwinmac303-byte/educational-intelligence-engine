import { z } from "zod";

/**
 * The study-notes manifest (content/study-notes/jee/manifest.json), written
 * by scripts/build-study-notes.ts. One entry per chapter PDF, keyed by
 * subject code and a stable chapter id, so chapter-wise quizzes can attach
 * to the same chapters later. The file path is relative to the collection
 * directory; the server only ever serves paths listed here.
 */

const pageRange = z.object({ first: z.int().min(1), last: z.int().min(1) });
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const relFile = z.string().regex(/^[a-z]+\/[a-z0-9-]+\.pdf$/);

export const SUBJECT_CODES = ["physics", "chemistry", "mathematics"] as const;
export type StudySubjectCode = (typeof SUBJECT_CODES)[number];

export const REVIEW_TAGS = ["Adv only", "Main only", "Beyond syllabus", "Check"] as const;

const chapterSchema = z.object({
  /** Stable identifier for future associations (quizzes, progress). */
  id: z.string().regex(/^jee-[a-z]+-\d{2}$/),
  number: z.int().min(1),
  order: z.int().min(1),
  /** URL segment, unique within the subject. */
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(1),
  /**
   * The notes' own syllabus tag for the whole chapter, assigned by the AI
   * against the JEE Main 2027 and JEE Advanced 2026 syllabus PDFs. Not
   * human-confirmed (status.note says so).
   */
  scope: z.enum(["main_and_advanced", "advanced_only"]),
  /** Pages of the source PDF this chapter came from (traceability). */
  sourcePages: pageRange,
  file: relFile,
  /** Pages in the chapter file: the cover page plus the chapter pages. */
  pages: z.int().min(2),
  bytes: z.int().min(1),
  sha256: sha,
  /** Review tags that occur in the chapter's pages. */
  reviewTags: z.array(z.enum(REVIEW_TAGS)),
});

const subjectSchema = z.object({
  code: z.enum(SUBJECT_CODES),
  name: z.string().min(1),
  source: z.object({
    file: z.string().min(1),
    version: z.string().min(1),
    draftedOn: z.iso.date(),
    pages: z.int().min(1),
    bytes: z.int().min(1),
    sha256: sha,
    prefacePages: z.object({ cover: z.int(), contents: z.int() }),
  }),
  chapters: z.array(chapterSchema).min(1),
  appendix: z.object({
    title: z.string().min(1),
    sourcePages: pageRange,
    file: relFile,
    pages: z.int().min(2),
    bytes: z.int().min(1),
    sha256: sha,
  }),
});

export const studyNotesManifestSchema = z.object({
  schemaVersion: z.literal(1),
  collection: z.literal("jee-short-notes"),
  title: z.string().min(1),
  tracks: z.array(z.enum(["JEE_MAIN", "JEE_ADV"])).min(1),
  status: z.object({
    /** Never "verified" or "approved": the notes have no human approval yet. */
    code: z.literal("ai_draft_not_reviewed"),
    humanApprovals: z.int().min(0),
    requiredApprovals: z.literal(2),
    note: z.string().min(1),
  }),
  generator: z.string().min(1),
  subjects: z.array(subjectSchema).length(SUBJECT_CODES.length),
});

export type StudyNotesManifest = z.infer<typeof studyNotesManifestSchema>;
export type StudyNotesSubject = StudyNotesManifest["subjects"][number];
export type StudyNotesChapter = StudyNotesSubject["chapters"][number];
