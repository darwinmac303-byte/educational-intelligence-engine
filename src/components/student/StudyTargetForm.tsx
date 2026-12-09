"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { LOCAL_KEYS, parsePrefs, savePrefs } from "@/lib/student/local-store";
import { notifyStorageChange, useStorageItem } from "./useStorageItem";

/** The weekly study-day target, kept on this device until the Stage 7 preferences table exists. */
export function StudyTargetForm() {
  const raw = useStorageItem("local", LOCAL_KEYS.prefs);
  const prefs = parsePrefs(raw ?? null);
  const [choice, setChoice] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const value = choice ?? prefs.weeklyTarget;

  return (
    <form
      className="flex max-w-md flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = savePrefs(window.localStorage, { ...prefs, weeklyTarget: value });
        notifyStorageChange();
        setChoice(null);
        setMessage(ok ? "Saved on this device." : "Could not save: this browser blocks storage.");
      }}
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium text-ink">Study days per week</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <label
              key={n}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-line-strong text-sm font-semibold text-ink has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-on-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name="weeklyTarget"
                value={n}
                checked={value === n}
                onChange={() => setChoice(n)}
                className="sr-only"
              />
              {n}
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-muted">
          A study day is any day you answer at least one question. Missing a day costs nothing:
          there are no streaks.
        </p>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={raw === undefined}>
          Save target
        </Button>
        <span role="status" className="text-sm text-ink-muted">
          {message}
        </span>
      </div>
      <p className="text-xs text-ink-muted">
        Kept in this browser only for now, so other devices show the default of 4.
      </p>
    </form>
  );
}
