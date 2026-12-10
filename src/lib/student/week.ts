/**
 * Weekly study rhythm (FINAL_IMPLEMENTATION_PLAN §3: no streaks). Weeks run
 * Monday to Sunday in India Standard Time (UTC+05:30, no daylight saving).
 * A day counts when the student answered at least one question that day.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Calendar day in IST, as YYYY-MM-DD. */
export function istDayKey(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Monday 00:00 IST of the week containing `now`, as a UTC instant. */
export function weekStart(now: Date): Date {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const dayIndex = (shifted.getUTCDay() + 6) % 7; // Monday = 0
  const midnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  return new Date(midnight - dayIndex * DAY_MS - IST_OFFSET_MS);
}

export type WeekDay = {
  readonly key: string;
  readonly label: (typeof LABELS)[number];
  readonly studied: boolean;
  readonly isToday: boolean;
  readonly isFuture: boolean;
};

export type WeekRhythm = {
  readonly days: readonly WeekDay[];
  readonly studiedDays: number;
  readonly target: number;
  readonly targetMet: boolean;
};

export const DEFAULT_WEEKLY_TARGET = 4;

export function weekRhythm(
  activity: readonly (Date | null)[],
  now: Date,
  target = DEFAULT_WEEKLY_TARGET,
): WeekRhythm {
  const start = weekStart(now).getTime();
  const todayKey = istDayKey(now);
  const studied = new Set(activity.filter((d): d is Date => d !== null).map(istDayKey));
  const days = LABELS.map((label, i) => {
    const key = istDayKey(new Date(start + i * DAY_MS));
    return {
      key,
      label,
      studied: studied.has(key),
      isToday: key === todayKey,
      isFuture: key > todayKey,
    };
  });
  const studiedDays = days.filter((d) => d.studied).length;
  const safeTarget = Math.min(7, Math.max(1, Math.round(target)));
  return { days, studiedDays, target: safeTarget, targetMet: studiedDays >= safeTarget };
}
