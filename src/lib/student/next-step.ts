/**
 * The one next step on Home (S-05). A fixed, visible rule (first match
 * wins), so the student can always see why it was chosen; no model and no
 * engine recommendation is involved:
 *
 *   1. resume an unfinished practice set or test in this context;
 *   2. continue the chapter practised most recently in the last 14 days
 *      that still needs evidence;
 *   3. review wrong answers from the last 14 days;
 *   4. start the first chapter of the syllabus not practised yet;
 *   5. otherwise open the practice hub.
 */

export const RECENT_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export type OpenAttempt = {
  readonly id: string;
  readonly title: string;
  readonly mode: "practice" | "exam";
  readonly startedAt: Date;
  readonly deadlineAt: Date | null;
};

export type ChapterActivity = {
  readonly code: string;
  readonly name: string;
  readonly href: string;
  readonly lastAnsweredAt: Date | null;
  readonly evidenceComplete: boolean;
};

export type NextStepInput = {
  readonly now: Date;
  readonly openAttempts: readonly OpenAttempt[];
  readonly chapters: readonly ChapterActivity[];
  readonly recentWrong: number;
  /** Syllabus chapters in order, with the student's answer counts. */
  readonly syllabus: readonly { code: string; name: string; href: string; answered: number }[];
};

export type NextStep = {
  readonly kind: "resume" | "continue_chapter" | "review_mistakes" | "start_chapter" | "practice";
  readonly title: string;
  readonly reason: string;
  readonly href: string;
  readonly action: string;
};

export function nextStep(input: NextStepInput): NextStep {
  const now = input.now.getTime();
  const open = input.openAttempts
    .filter((a) => a.deadlineAt === null || a.deadlineAt.getTime() > now)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
  if (open)
    return {
      kind: "resume",
      title: `Resume: ${open.title}`,
      reason:
        open.mode === "exam"
          ? "You have a timed test in progress. Its timer keeps running on the server."
          : "You have a practice set you have not finished.",
      href: `/attempts/${open.id}`,
      action: open.mode === "exam" ? "Resume test" : "Resume practice",
    };

  const recent = input.chapters
    .filter(
      (c) =>
        !c.evidenceComplete &&
        c.lastAnsweredAt !== null &&
        now - c.lastAnsweredAt.getTime() <= RECENT_DAYS * DAY_MS,
    )
    .sort((a, b) => b.lastAnsweredAt!.getTime() - a.lastAnsweredAt!.getTime())[0];
  if (recent)
    return {
      kind: "continue_chapter",
      title: `Continue ${recent.name}`,
      reason: `You practised this chapter recently and it still needs more answers before it can be analysed.`,
      href: recent.href,
      action: "Continue chapter",
    };

  if (input.recentWrong > 0)
    return {
      kind: "review_mistakes",
      title: "Review your recent mistakes",
      reason: `${input.recentWrong} ${input.recentWrong === 1 ? "answer was" : "answers were"} wrong in the last ${RECENT_DAYS} days.`,
      href: "/revise",
      action: "Review mistakes",
    };

  const fresh = input.syllabus.find((c) => c.answered === 0);
  if (fresh)
    return {
      kind: "start_chapter",
      title: `Start ${fresh.name}`,
      reason: "The first chapter in your syllabus that you have not practised yet.",
      href: fresh.href,
      action: "Open chapter",
    };

  return {
    kind: "practice",
    title: "Start a practice set",
    reason: "Choose a subject or chapter and the number of questions.",
    href: "/practice",
    action: "Go to practice",
  };
}
