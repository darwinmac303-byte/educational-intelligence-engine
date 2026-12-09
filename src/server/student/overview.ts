import "server-only";
import { cache } from "react";
import { attemptsInContext, eventsInContext } from "@/lib/student/activity";
import type { StudyContext } from "@/lib/student/contexts";
import type { Result } from "@/lib/result";
import { getTrackActivity, type StudyEvent } from "@/server/analytics";
import type { WeaknessReport } from "@/server/engine";
import { listAttempts, type AttemptSummary } from "@/server/exams";
import type { UserClient } from "@/server/supabase/types";
import { getContextSyllabus, type ContextSyllabus } from "./syllabus";

export type ContextOverview = {
  readonly syllabus: Result<ContextSyllabus>;
  /** The analysis of this context's answers (for CBSE, the class's chapters only). */
  readonly report: WeaknessReport | null;
  readonly activityFailed: boolean;
  /** The student's answer events in this context only. */
  readonly events: readonly StudyEvent[];
  readonly attempts: readonly AttemptSummary[];
  readonly attemptsFailed: boolean;
  readonly names: {
    readonly subjects: ReadonlyMap<string, string>;
    readonly chapters: ReadonlyMap<string, string>;
  };
};

/**
 * Everything Home, Learn, Progress and Revise read about one study context,
 * loaded once per request: the context's syllabus, the student's events and
 * attempts limited to it, and the track analysis.
 */
export const loadContextOverview = cache(
  async (client: UserClient, context: StudyContext): Promise<ContextOverview> => {
    const cbse = context.trackCode === "CBSE";
    const [syllabus, attempts] = await Promise.all([
      getContextSyllabus(client, context),
      listAttempts(client, { track: context.trackCode, limit: 100 }),
    ]);
    const chapters = syllabus.ok ? syllabus.value.chapters : [];
    const codes = new Set(chapters.map((c) => c.code));
    // A CBSE context is one class: analyse that class's answers only.
    const activity = await getTrackActivity(client, context.trackCode, cbse ? codes : undefined);
    return {
      syllabus,
      report: activity.ok ? activity.value.report : null,
      activityFailed: !activity.ok,
      events: activity.ok ? eventsInContext(activity.value.events, context, codes) : [],
      attempts: attempts.ok ? attemptsInContext(attempts.value, context, codes) : [],
      attemptsFailed: !attempts.ok,
      names: {
        subjects: new Map(syllabus.ok ? syllabus.value.subjects.map((s) => [s.code, s.name]) : []),
        chapters: new Map(chapters.map((c) => [c.code, c.name])),
      },
    };
  },
);
