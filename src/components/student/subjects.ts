/** Subject identifiers: small colour marks only, always next to the name. */
const SUBJECT_CLASS: Record<string, { dot: string; text: string }> = {
  physics: { dot: "bg-subject-physics", text: "text-subject-physics" },
  chemistry: { dot: "bg-subject-chemistry", text: "text-subject-chemistry" },
  mathematics: { dot: "bg-subject-maths", text: "text-subject-maths" },
  biology: { dot: "bg-subject-biology", text: "text-subject-biology" },
};

export function subjectClasses(code: string): { dot: string; text: string } {
  return SUBJECT_CLASS[code] ?? { dot: "bg-ink-muted", text: "text-ink-muted" };
}

/** Readable subject names for codes when no name is at hand. */
export function subjectName(code: string): string {
  const known: Record<string, string> = {
    physics: "Physics",
    chemistry: "Chemistry",
    mathematics: "Mathematics",
    biology: "Biology",
  };
  return known[code] ?? code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
