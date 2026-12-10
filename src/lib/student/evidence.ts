/**
 * Chapter evidence (S-08, S-21). Shows how much has been answered against
 * the approved chapter minimums (15 answers over 3 sessions,
 * docs/AI_ARCHITECTURE.md §8). It describes the amount of evidence only:
 * never mastery, ability, rank or a prediction.
 */

/** APPROVED 2026-11-27 (mirrors WEAKNESS_CONFIG.chapter in src/server/engine/weakness.ts). */
export const CHAPTER_MINIMUM = { items: 15, sessions: 3 } as const;

export type EvidenceState = "none" | "building" | "enough";

export type ChapterEvidence = {
  readonly items: number;
  readonly sessions: number;
  readonly correct: number;
  readonly state: EvidenceState;
  readonly label: string;
  readonly detail: string;
  /** 0–1, the smaller of the two progress fractions, for a meter. */
  readonly fraction: number;
};

export function chapterEvidence(
  stats: { readonly items: number; readonly sessions: number; readonly correct: number } | null,
): ChapterEvidence {
  const items = stats?.items ?? 0;
  const sessions = stats?.sessions ?? 0;
  const correct = stats?.correct ?? 0;
  const fraction = Math.min(1, items / CHAPTER_MINIMUM.items, sessions / CHAPTER_MINIMUM.sessions);
  const progress = `${Math.min(items, CHAPTER_MINIMUM.items)} of ${CHAPTER_MINIMUM.items} answers, ${Math.min(sessions, CHAPTER_MINIMUM.sessions)} of ${CHAPTER_MINIMUM.sessions} sessions`;
  if (items === 0)
    return {
      items,
      sessions,
      correct,
      state: "none",
      label: "Not started",
      detail: `No answers yet. Analysis needs ${CHAPTER_MINIMUM.items} answers over ${CHAPTER_MINIMUM.sessions} sessions.`,
      fraction: 0,
    };
  if (items < CHAPTER_MINIMUM.items || sessions < CHAPTER_MINIMUM.sessions)
    return {
      items,
      sessions,
      correct,
      state: "building",
      label: "Building evidence",
      detail: progress,
      fraction,
    };
  return {
    items,
    sessions,
    correct,
    state: "enough",
    label: "Enough evidence",
    detail: `${items} answers over ${sessions} sessions: enough for chapter analysis.`,
    fraction: 1,
  };
}
