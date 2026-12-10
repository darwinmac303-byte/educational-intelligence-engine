/**
 * Shaping the student's own answer events and attempts for one study
 * context. Pure. For CBSE, a context is one class: only events and attempts
 * in that class's chapters belong to it, so nothing from another class (or
 * another track) appears.
 */
import type { StudyContext } from "./contexts";

export type ActivityEvent = {
  readonly attemptId: string;
  readonly chapterCode: string;
  readonly chapterName: string;
  readonly subjectCode: string;
  readonly answeredAt: string | null;
  readonly isCorrect: boolean | null;
};

export type ScopedAttempt = {
  readonly scope: { readonly subject: string | null; readonly chapter: string | null };
};

export function eventsInContext<E extends ActivityEvent>(
  events: readonly E[],
  context: StudyContext,
  chapterCodes: ReadonlySet<string>,
): E[] {
  return context.trackCode === "CBSE"
    ? events.filter((e) => chapterCodes.has(e.chapterCode))
    : [...events];
}

export function attemptsInContext<A extends ScopedAttempt>(
  attempts: readonly A[],
  context: StudyContext,
  chapterCodes: ReadonlySet<string>,
): A[] {
  if (context.trackCode !== "CBSE") return [...attempts];
  return attempts.filter((a) => a.scope.chapter !== null && chapterCodes.has(a.scope.chapter));
}

export type ChapterTouch = {
  readonly code: string;
  readonly name: string;
  readonly answered: number;
  readonly correct: number;
  readonly lastAnsweredAt: Date | null;
};

/** Per chapter: answers (every attempt, not only first attempts) and the latest answer time. */
export function chapterTouches(events: readonly ActivityEvent[]): Map<string, ChapterTouch> {
  const map = new Map<string, ChapterTouch>();
  for (const e of events) {
    if (e.isCorrect === null) continue;
    const prev = map.get(e.chapterCode);
    const at = e.answeredAt ? new Date(e.answeredAt) : null;
    map.set(e.chapterCode, {
      code: e.chapterCode,
      name: prev?.name ?? e.chapterName,
      answered: (prev?.answered ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (e.isCorrect ? 1 : 0),
      lastAnsweredAt:
        at && (!prev?.lastAnsweredAt || at > prev.lastAnsweredAt)
          ? at
          : (prev?.lastAnsweredAt ?? null),
    });
  }
  return map;
}

/** Wrong answers since `since`, newest first. */
export function recentMistakes<E extends ActivityEvent>(events: readonly E[], since: Date): E[] {
  return events
    .filter(
      (e) => e.isCorrect === false && e.answeredAt !== null && new Date(e.answeredAt) >= since,
    )
    .sort((a, b) => (b.answeredAt ?? "").localeCompare(a.answeredAt ?? ""));
}

export function attemptLabel(
  a: { readonly mode: "practice" | "exam"; readonly scope: ScopedAttempt["scope"] },
  names: {
    readonly subjects: ReadonlyMap<string, string>;
    readonly chapters: ReadonlyMap<string, string>;
  },
): string {
  const kind = a.mode === "exam" ? "Timed test" : "Practice";
  const what = a.scope.chapter
    ? (names.chapters.get(a.scope.chapter) ?? "One chapter")
    : a.scope.subject
      ? (names.subjects.get(a.scope.subject) ?? a.scope.subject)
      : "All subjects";
  return `${kind} · ${what}`;
}

export type MistakeGroup = {
  readonly chapterCode: string;
  readonly chapterName: string;
  readonly subjectCode: string;
  /** Questions whose latest answer is still wrong. */
  readonly open: number;
  /** Questions answered wrong before and right on the latest try. */
  readonly fixed: number;
  /** The attempt with the most recent wrong answer in this chapter (for Review). */
  readonly latestAttemptId: string;
  readonly lastWrongAt: string;
};

/**
 * Revise: the student's mistakes per chapter. A question counts once, by
 * its latest answer: still wrong is "to revise", later right is "fixed".
 * Chapters with open mistakes come first, most recent first.
 */
export function mistakeGroups<E extends ActivityEvent & { readonly questionId: string }>(
  events: readonly E[],
): MistakeGroup[] {
  const byQuestion = new Map<string, E[]>();
  for (const e of events) {
    if (e.isCorrect === null || e.answeredAt === null) continue;
    byQuestion.set(e.questionId, [...(byQuestion.get(e.questionId) ?? []), e]);
  }
  const groups = new Map<string, { group: MistakeGroup }>();
  for (const list of byQuestion.values()) {
    const sorted = [...list].sort((a, b) => (a.answeredAt ?? "").localeCompare(b.answeredAt ?? ""));
    const wrongs = sorted.filter((e) => e.isCorrect === false);
    const lastWrong = wrongs.at(-1);
    const latest = sorted.at(-1);
    if (!lastWrong || !latest) continue;
    const prev = groups.get(lastWrong.chapterCode)?.group;
    const isOpen = latest.isCorrect === false;
    const newer = !prev || (lastWrong.answeredAt ?? "") > prev.lastWrongAt;
    groups.set(lastWrong.chapterCode, {
      group: {
        chapterCode: lastWrong.chapterCode,
        chapterName: prev?.chapterName ?? lastWrong.chapterName,
        subjectCode: lastWrong.subjectCode,
        open: (prev?.open ?? 0) + (isOpen ? 1 : 0),
        fixed: (prev?.fixed ?? 0) + (isOpen ? 0 : 1),
        latestAttemptId: newer
          ? lastWrong.attemptId
          : (prev?.latestAttemptId ?? lastWrong.attemptId),
        lastWrongAt: newer ? (lastWrong.answeredAt ?? "") : (prev?.lastWrongAt ?? ""),
      },
    });
  }
  return [...groups.values()]
    .map((g) => g.group)
    .sort(
      (a, b) =>
        Number(b.open > 0) - Number(a.open > 0) || b.lastWrongAt.localeCompare(a.lastWrongAt),
    );
}

/** Device-local items (bookmarks) that belong to this context: same track and, for CBSE, this class's chapters. */
export function savedInContext<
  T extends { readonly trackCode?: string; readonly chapterCode?: string | null },
>(
  items: readonly T[],
  context: { readonly trackCode: string },
  chapterCodes: ReadonlySet<string>,
): T[] {
  return items.filter(
    (i) =>
      i.trackCode === context.trackCode &&
      (context.trackCode !== "CBSE" || (i.chapterCode != null && chapterCodes.has(i.chapterCode))),
  );
}
