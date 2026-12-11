import { SUBJECT_CODES, type StudySubjectCode } from "./manifest";

/**
 * Study navigation (pure): Subject → Learning options → feature.
 *
 *   /study                                   subject selection
 *   /study/{subject}                         learning options
 *   /study/{subject}/notes                   chapter selection (short notes)
 *   /study/{subject}/notes/{chapter}         chapter notes reader
 *
 * Reserved for later phases, not built (no route exists, so nothing links
 * there and a typed URL is a plain 404):
 *
 *   /study/{subject}/chapter-quiz            chapter selection → chapter quiz
 *   /study/{subject}/chapter-quiz/{chapter}
 *   /study/{subject}/overall-quiz            whole-subject quiz
 *
 * Quizzes will reuse the chapter ids from the notes manifest, so a chapter's
 * notes and its quiz share one identity.
 */

export const STUDY_BASE = "/study";

export function isStudySubject(value: string): value is StudySubjectCode {
  return (SUBJECT_CODES as readonly string[]).includes(value);
}

export const subjectHref = (subject: StudySubjectCode) => `${STUDY_BASE}/${subject}`;
export const notesHref = (subject: StudySubjectCode) => `${STUDY_BASE}/${subject}/notes`;
export const chapterHref = (subject: StudySubjectCode, slug: string) =>
  `${STUDY_BASE}/${subject}/notes/${slug}`;

/** The PDF behind a chapter (or the review appendix); `download` asks for an attachment. */
export function notesFileHref(subject: StudySubjectCode, slug: string, download = false) {
  return `/api/v1/study-notes/${subject}/${slug}/file${download ? "?download=1" : ""}`;
}

export const APPENDIX_SLUG = "review-appendix";

export type LearningOption = {
  readonly key: "notes" | "chapter-quiz" | "overall-quiz";
  readonly label: string;
  readonly description: string;
  /** Only "available" options link anywhere. */
  readonly status: "available" | "coming_soon";
};

export const LEARNING_OPTIONS: readonly LearningOption[] = [
  {
    key: "notes",
    label: "Short Notes",
    description: "Chapter-wise notes to read here or download as PDF.",
    status: "available",
  },
  {
    key: "chapter-quiz",
    label: "Chapter-wise Quiz",
    description: "Pick a chapter and test yourself on it.",
    status: "coming_soon",
  },
  {
    key: "overall-quiz",
    label: "Overall Quiz",
    description: "One quiz across the whole subject.",
    status: "coming_soon",
  },
];

export function optionHref(subject: StudySubjectCode, option: LearningOption): string | null {
  return option.status === "available" && option.key === "notes" ? notesHref(subject) : null;
}

/** The chapters either side of `slug` in reading order. */
export function neighbours<T extends { slug: string; order: number }>(
  chapters: readonly T[],
  slug: string,
): { index: number; previous: T | null; next: T | null } {
  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  const index = sorted.findIndex((c) => c.slug === slug);
  if (index < 0) return { index, previous: null, next: null };
  return { index, previous: sorted[index - 1] ?? null, next: sorted[index + 1] ?? null };
}

/** File name offered on download, e.g. "EIE-JEE-Physics-02-kinematics-AI-draft.pdf". */
export function downloadName(subjectName: string, file: string): string {
  const base =
    file
      .split("/")
      .pop()
      ?.replace(/\.pdf$/, "") ?? "notes";
  return `EIE-JEE-${subjectName}-${base}-AI-draft.pdf`;
}

/** Human size, e.g. "143 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
