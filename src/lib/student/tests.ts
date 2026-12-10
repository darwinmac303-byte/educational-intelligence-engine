/**
 * Timed test formats in the EIE practice format (S-15). These are EIE's own
 * lengths, not official exam patterns; full mock tests wait for confirmed
 * patterns and an active exam configuration (ADR-033).
 */
export type TestFormat = {
  readonly key: "chapter" | "subject" | "custom";
  readonly title: string;
  readonly summary: string;
  readonly scope: "chapter" | "subject" | "any";
  readonly questions: number;
  readonly minutes: number;
  /** Whether the student can change the length. */
  readonly adjustable: boolean;
};

export const TEST_FORMATS: readonly TestFormat[] = [
  {
    key: "chapter",
    title: "Chapter test",
    summary: "10 questions from one chapter in 15 minutes.",
    scope: "chapter",
    questions: 10,
    minutes: 15,
    adjustable: false,
  },
  {
    key: "subject",
    title: "Subject test",
    summary: "20 questions across one subject in 30 minutes.",
    scope: "subject",
    questions: 20,
    minutes: 30,
    adjustable: false,
  },
  {
    key: "custom",
    title: "Custom timed test",
    summary: "Choose the scope, the number of questions and the time.",
    scope: "any",
    questions: 15,
    minutes: 20,
    adjustable: true,
  },
];

export function findTestFormat(key: string): TestFormat | null {
  return TEST_FORMATS.find((t) => t.key === key) ?? null;
}
