import "server-only";
import { cache } from "react";
import { attemptLabel } from "@/lib/student/activity";
import { readableName } from "@/lib/student/format";
import { getTrackSyllabus } from "@/server/curriculum";
import type { UserClient } from "@/server/supabase/types";

/** Subject and chapter names of one track's current syllabus, for attempt titles. */
export const trackNames = cache(async (client: UserClient, track: string) => {
  const s = await getTrackSyllabus(client, track);
  const subjects = new Map<string, string>();
  const chapters = new Map<string, string>();
  if (s.ok)
    for (const subject of s.value.subjects) {
      subjects.set(subject.code, subject.name);
      for (const g of subject.classes)
        for (const u of g.units)
          for (const c of u.chapters) chapters.set(c.code, readableName(c.name));
    }
  return { trackName: s.ok ? s.value.track.name : track, subjects, chapters };
});

/** "JEE Main · Practice · Laws of motion" from what the student chose. */
export async function attemptTitle(
  client: UserClient,
  a: {
    trackCode: string;
    mode: "practice" | "exam";
    scope: { subject: string | null; chapter: string | null };
  },
): Promise<string> {
  const names = await trackNames(client, a.trackCode);
  return `${names.trackName} · ${attemptLabel(a, names)}`;
}
