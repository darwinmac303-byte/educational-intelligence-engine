/** Display helpers shared by the student pages. Pure. */

export type MarkingView = {
  readonly correct: number;
  readonly incorrect: number;
  readonly unanswered: number;
  readonly official: boolean;
};

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function markingText(m: MarkingView): string {
  return `${signed(m.correct)} correct, ${signed(m.incorrect)} wrong, ${signed(m.unanswered)} unanswered${
    m.official ? "" : " (unofficial practice marking)"
  }`;
}

/** The stored answer key as text. Returns "" for shapes it does not know. */
export function keyText(key: unknown): string {
  if (!key || typeof key !== "object") return "";
  const k = key as { type?: string; correct?: unknown; value?: unknown; unit?: unknown };
  if (k.type === "mcq_single" && typeof k.correct === "string") return `Option ${k.correct}`;
  if ((k.type === "mcq_multi" || k.type === "assertion_reason") && Array.isArray(k.correct))
    return `Option${k.correct.length === 1 ? "" : "s"} ${k.correct.join(", ")}`;
  if (k.type === "assertion_reason" && typeof k.correct === "string") return `Option ${k.correct}`;
  if (typeof k.value === "number")
    return `${k.value}${typeof k.unit === "string" && k.unit ? ` ${k.unit}` : ""}`;
  return "";
}

/** The student's own answer as text. */
export function responseText(selected: readonly string[], text: string): string {
  if (selected.length > 0)
    return `Option${selected.length === 1 ? "" : "s"} ${selected.join(", ")}`;
  return text.trim();
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** "45 s", "2 min 05 s", "1 h 10 min". */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

const IST = "Asia/Kolkata";

export function formatDate(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: IST,
  }).format(new Date(iso));
}

export function formatDateTime(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: IST,
  }).format(new Date(iso));
}

/** Whole-number percentage, or null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Some official syllabi set chapter names in capitals. Shown in sentence
 * case for reading; the stored name is unchanged.
 */
export function readableName(name: string): string {
  if (name.length < 4 || name !== name.toUpperCase() || !/[A-Z]/.test(name)) return name;
  const lower = name.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
