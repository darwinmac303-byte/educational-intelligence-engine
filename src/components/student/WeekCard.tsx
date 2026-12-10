"use client";

import Link from "next/link";
import { LOCAL_KEYS, parsePrefs } from "@/lib/student/local-store";
import { weekRhythm } from "@/lib/student/week";
import { useStorageItem } from "./useStorageItem";
import { WeekRhythmView } from "./WeekRhythmView";

/**
 * This week's study days. The days come from the server (answer times);
 * the target is the student's choice, kept on this device for now.
 */
export function WeekCard({ activity, now }: { activity: readonly string[]; now: string }) {
  const target = parsePrefs(useStorageItem("local", LOCAL_KEYS.prefs) ?? null).weeklyTarget;
  const rhythm = weekRhythm(
    activity.map((a) => new Date(a)),
    new Date(now),
    target,
  );
  return (
    <section
      aria-labelledby="week-heading"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="week-heading" className="text-base font-semibold text-ink">
          This week
        </h2>
        <Link href="/settings/study" className="text-xs font-medium text-brand hover:underline">
          Change target
        </Link>
      </div>
      <WeekRhythmView rhythm={rhythm} />
      <p className="text-xs text-ink-muted">
        A study day is any day you answer a question. No streaks: a missed day costs nothing.
      </p>
    </section>
  );
}
