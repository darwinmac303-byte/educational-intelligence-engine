/** Pure shaping for the summary, result and review pages. */
import { readableName } from "@/lib/student/format";
import type { StudyEvent } from "@/server/analytics";
import type { AttemptView } from "@/server/exams";

export type QuestionOutcome = "correct" | "incorrect" | "unanswered";

export function outcomeOf(q: AttemptView["questions"][number]): QuestionOutcome {
  if (q.response?.isCorrect === true) return "correct";
  if (q.response?.isCorrect === false) return "incorrect";
  return "unanswered";
}

export type SubjectRow = {
  readonly code: string;
  readonly name: string;
  readonly score: number;
  readonly max: number;
  readonly correct: number;
  readonly total: number;
};

/** Per-subject rows from the stored result, named from the attempt's questions. */
export function subjectRows(attempt: AttemptView): SubjectRow[] {
  const per = attempt.result?.perSubject;
  if (!per || typeof per !== "object" || Array.isArray(per)) return [];
  const names = new Map(
    attempt.questions.flatMap((q) =>
      q.subject ? [[q.subject.code, q.subject.name] as const] : [],
    ),
  );
  return Object.entries(per).flatMap(([code, raw]) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const r = raw as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
    return [
      {
        code,
        name: names.get(code) ?? code,
        score: num(r.score),
        max: num(r.max),
        correct: num(r.correct),
        total: num(r.total),
      },
    ];
  });
}

export type ChapterRow = {
  readonly code: string;
  readonly name: string;
  readonly correct: number;
  readonly answered: number;
  readonly unanswered: number;
};

/** Chapter rows for one attempt only ("this test only"), from the analysis events. */
export function chapterRows(events: readonly StudyEvent[], attemptId: string): ChapterRow[] {
  const map = new Map<
    string,
    { name: string; correct: number; answered: number; unanswered: number }
  >();
  for (const e of events) {
    if (e.attemptId !== attemptId) continue;
    const row = map.get(e.chapterCode) ?? {
      name: readableName(e.chapterName),
      correct: 0,
      answered: 0,
      unanswered: 0,
    };
    if (e.isCorrect === null) row.unanswered += 1;
    else {
      row.answered += 1;
      if (e.isCorrect) row.correct += 1;
    }
    map.set(e.chapterCode, row);
  }
  return [...map.entries()]
    .map(([code, r]) => ({ code, ...r }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function totalTimeMs(attempt: AttemptView): number {
  return attempt.questions.reduce((sum, q) => sum + (q.response?.timeSpentMs ?? 0), 0);
}

/** True when every question used official marking. */
export function officialMarking(attempt: AttemptView): boolean {
  return attempt.questions.length > 0 && attempt.questions.every((q) => q.marking.official);
}
