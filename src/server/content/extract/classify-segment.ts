import { classify, type SyllabusIndex } from "../../engine/classify.ts";
import { estimateDifficulty } from "../../engine/difficulty.ts";
import type { QuestionType } from "../../engine/types.ts";

/**
 * Question metadata from an extracted question: its type, a provisional
 * difficulty, and a suggested place in a track's syllabus. All three are
 * suggestions labelled with their method; a reviewer confirms them
 * (docs/CONTENT_PIPELINE.md §2 stage ③).
 */

export type TypeGuess = { readonly type: QuestionType; readonly reason: string };

export function classifyQuestionType(
  stem: string,
  options: Readonly<Record<string, string>> | undefined,
  answer: string | undefined,
): TypeGuess {
  const optionCount = options ? Object.keys(options).length : 0;
  if (/\bassertion\b/i.test(stem) && /\breason\b/i.test(stem))
    return { type: "assertion_reason", reason: "stem has Assertion and Reason" };
  if (optionCount >= 2) {
    if ((answer && answer.includes(",")) || /\bone or more\b|\bmore than one\b/i.test(stem))
      return { type: "mcq_multi", reason: "options with more than one correct answer" };
    return { type: "mcq_single", reason: `${optionCount} options` };
  }
  if (
    /\bprove\b|\bshow that\b|\bderive\b|\bexplain\b|\bdescribe\b|\bdistinguish\b|\bdraw\b/i.test(
      stem,
    )
  )
    return { type: "subjective", reason: "asks for a proof, derivation or explanation" };
  if (answer && /^-?\d+$/.test(answer))
    return { type: "integer", reason: "answer key is an integer" };
  if (/\bnearest integer\b|\binteger value\b/i.test(stem))
    return { type: "integer", reason: "asks for an integer" };
  if (
    (answer && /^-?\d+(\.\d+)?$/.test(answer)) ||
    /\b(find|calculate|compute|determine|evaluate)\b/i.test(stem)
  )
    return { type: "numerical", reason: "asks for a computed value" };
  return { type: "subjective", reason: "no options or numeric cue" };
}

export type ChapterSuggestion = {
  readonly status: "classified" | "ambiguous" | "abstained";
  readonly subjectCode: string | null;
  readonly chapterCode: string | null;
  readonly topicCode: string | null;
  readonly score: number | null;
  readonly matchedTerms: readonly string[];
  readonly method: "bm25_syllabus";
};

export function suggestChapter(
  index: SyllabusIndex,
  text: string,
  subjectCode?: string,
): ChapterSuggestion {
  const c = classify(index, text, subjectCode ? { subjectCode } : {});
  const best = c.candidates[0];
  return {
    status: c.status,
    subjectCode: best?.subjectCode ?? null,
    chapterCode: c.status === "classified" ? (best?.chapterCode ?? null) : null,
    topicCode: c.status === "classified" ? (best?.topicCode ?? null) : null,
    score: best?.score ?? null,
    matchedTerms: best?.matchedTerms ?? [],
    method: "bm25_syllabus",
  };
}

export function heuristicDifficulty(type: QuestionType, stem: string) {
  const d = estimateDifficulty({ type, stem, solution: null });
  return { level: d.level, reasons: d.reasons, source: "heuristic" as const };
}
