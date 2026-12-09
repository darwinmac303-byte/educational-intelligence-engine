/**
 * SYNTHETIC DEMO DATA for the dev-only previews (Stage 0). Every item here
 * is an original, deliberately simple example written to show the
 * interface; none is an official exam question, none has been reviewed,
 * and the marking is a demo marking, not any exam's pattern. The answers
 * are elementary arithmetic, checked below in demo-data.test.ts.
 */
import type { DemoKeys } from "@/components/student/runner/transport";
import type { Json } from "@/lib/database.types";
import type { AttemptQuestionView, AttemptView } from "@/server/exams";

export const DEMO_NOTICE = "Development preview · synthetic demo data · not real results";

const MARKING = {
  scheme: "demo",
  correct: 1,
  incorrect: 0,
  unanswered: 0,
  official: false,
} as const;
const SUBJECTS = {
  physics: { code: "physics", name: "Physics" },
  chemistry: { code: "chemistry", name: "Chemistry" },
  maths: { code: "maths", name: "Mathematics" },
} as const;

type DemoItem = {
  readonly id: string;
  readonly subject: keyof typeof SUBJECTS;
  readonly type: "mcq_single" | "mcq_multi" | "integer";
  readonly stem: string;
  readonly options: readonly { label: string; body: string }[];
  readonly answerUnit: string | null;
  readonly correct: readonly string[] | number;
  readonly explanation: string;
};

const opts = (...bodies: string[]) => bodies.map((body, i) => ({ label: "ABCD"[i] ?? "?", body }));

export const DEMO_ITEMS: readonly DemoItem[] = [
  {
    id: "demo-q1",
    subject: "physics",
    type: "mcq_single",
    stem: "Demo question. A cyclist covers 120 m in 20 s at a constant speed. What is the speed?",
    options: opts("4 m/s", "6 m/s", "12 m/s", "24 m/s"),
    answerUnit: null,
    correct: ["B"],
    explanation: "Speed = distance ÷ time = 120 m ÷ 20 s = 6 m/s.",
  },
  {
    id: "demo-q2",
    subject: "physics",
    type: "integer",
    stem: "Demo question. A net force of 12 N acts on a 3 kg block. What is its acceleration?",
    options: [],
    answerUnit: "m/s²",
    correct: 4,
    explanation: "a = F ÷ m = 12 N ÷ 3 kg = 4 m/s².",
  },
  {
    id: "demo-q3",
    subject: "chemistry",
    type: "mcq_single",
    stem: "Demo question. How many moles are in 36 g of water? Take the molar mass of water as 18 g/mol.",
    options: opts("0.5", "1", "2", "18"),
    answerUnit: null,
    correct: ["C"],
    explanation: "Moles = mass ÷ molar mass = 36 g ÷ 18 g/mol = 2 mol.",
  },
  {
    id: "demo-q4",
    subject: "chemistry",
    type: "mcq_multi",
    stem: "Demo question. Which of these are noble gases? Choose all that apply.",
    options: opts("Helium", "Nitrogen", "Argon", "Chlorine"),
    answerUnit: null,
    correct: ["A", "C"],
    explanation: "Helium and argon are in group 18 (noble gases); nitrogen and chlorine are not.",
  },
  {
    id: "demo-q5",
    subject: "maths",
    type: "mcq_single",
    stem: "Demo question. What is the value of 2x + 3 when x = 4?",
    options: opts("5", "9", "11", "14"),
    answerUnit: null,
    correct: ["C"],
    explanation: "2 × 4 + 3 = 11.",
  },
  {
    id: "demo-q6",
    subject: "maths",
    type: "integer",
    stem: "Demo question. What is the sum of the first 10 natural numbers?",
    options: [],
    answerUnit: null,
    correct: 55,
    explanation: "1 + 2 + … + 10 = 10 × 11 ÷ 2 = 55.",
  },
];

export const DEMO_KEYS: DemoKeys = Object.fromEntries(
  DEMO_ITEMS.map((i) => [i.id, { correct: i.correct, explanation: i.explanation, marks: MARKING }]),
);

/** The stored-key shape the review and result pages read. */
function demoKey(item: DemoItem): Json {
  if (typeof item.correct === "number") return { type: "numeric", value: item.correct };
  return item.type === "mcq_single"
    ? { type: item.type, correct: item.correct[0] ?? "" }
    : { type: item.type, correct: [...item.correct] };
}

function question(
  item: DemoItem,
  position: number,
  response: AttemptQuestionView["response"],
  reveal: boolean,
): AttemptQuestionView {
  return {
    id: item.id,
    position,
    type: item.type,
    stem: item.stem,
    origin: "synthetic_fixture",
    workflowState: "draft",
    subject: SUBJECTS[item.subject],
    options: item.options,
    answerUnit: item.answerUnit,
    marking: MARKING,
    response,
    review: reveal ? { key: demoKey(item), explanation: item.explanation } : null,
  };
}

/** An open demo attempt (exam or practice) at `now`. */
export function demoAttempt(mode: "exam" | "practice", now: Date): AttemptView {
  return {
    id: `demo-${mode}`,
    title: mode === "exam" ? "Demo timed test" : "Demo practice set",
    trackCode: "DEMO",
    mode,
    status: "in_progress",
    startedAt: now.toISOString(),
    deadlineAt: mode === "exam" ? new Date(now.getTime() + 15 * 60_000).toISOString() : null,
    submittedAt: null,
    scope: { subject: null, chapter: null },
    serverNow: now.toISOString(),
    questions: DEMO_ITEMS.map((item, i) => question(item, i + 1, null, false)),
    result: null,
  };
}

/**
 * A submitted demo test with a fixed, made-up set of answers (4 right,
 * 1 wrong, 1 unanswered) to show the result layout. Not a real result.
 */
export function demoResult(now: Date): AttemptView {
  const answers: Record<
    string,
    { selected: string[]; text: string; isCorrect: boolean | null; time: number }
  > = {
    "demo-q1": { selected: ["B"], text: "", isCorrect: true, time: 48_000 },
    "demo-q2": { selected: [], text: "4", isCorrect: true, time: 65_000 },
    "demo-q3": { selected: ["B"], text: "", isCorrect: false, time: 92_000 },
    "demo-q4": { selected: ["A", "C"], text: "", isCorrect: true, time: 71_000 },
    "demo-q5": { selected: ["C"], text: "", isCorrect: true, time: 30_000 },
    "demo-q6": { selected: [], text: "", isCorrect: null, time: 12_000 },
  };
  const questions = DEMO_ITEMS.map((item, i) => {
    const a = answers[item.id]!;
    const answered = a.selected.length > 0 || a.text !== "";
    return question(
      item,
      i + 1,
      {
        selected: a.selected,
        text: a.text,
        status: answered ? "answered" : "visited",
        isCorrect: a.isCorrect,
        score: a.isCorrect ? MARKING.correct : answered ? MARKING.incorrect : MARKING.unanswered,
        locked: true,
        timeSpentMs: a.time,
      },
      true,
    );
  });
  const per: Record<string, { score: number; max: number; correct: number; total: number }> = {};
  for (const q of questions) {
    const code = q.subject?.code ?? "other";
    const row = per[code] ?? { score: 0, max: 0, correct: 0, total: 0 };
    row.total += 1;
    row.max += MARKING.correct;
    if (q.response?.isCorrect) {
      row.correct += 1;
      row.score += MARKING.correct;
    }
    per[code] = row;
  }
  const correct = questions.filter((q) => q.response?.isCorrect === true).length;
  const incorrect = questions.filter((q) => q.response?.isCorrect === false).length;
  return {
    ...demoAttempt("exam", new Date(now.getTime() - 20 * 60_000)),
    id: "demo-result",
    status: "submitted",
    submittedAt: now.toISOString(),
    questions,
    result: {
      score: correct * MARKING.correct + incorrect * MARKING.incorrect,
      maxScore: questions.length * MARKING.correct,
      correct,
      incorrect,
      unanswered: questions.length - correct - incorrect,
      perSubject: per,
    },
  };
}
