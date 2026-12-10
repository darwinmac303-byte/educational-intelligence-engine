/**
 * Device-local student data for v1 (FINAL_IMPLEMENTATION_PLAN §6, Stages 6
 * and 7 need migrations that are not approved yet): bookmarks, problem
 * reports, the weekly target and in-app notification choices live in this
 * browser only. Integration point: replace these readers and writers with
 * the server services when the Stage 6/7 tables exist; the shapes below are
 * what the UI needs.
 */
import { z } from "zod";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const bookmarkSchema = z.object({
  attemptQuestionId: z.string().min(1).max(64),
  attemptId: z.string().min(1).max(64),
  position: z.number().int().min(1).max(500),
  title: z.string().max(200),
  excerpt: z.string().max(160),
  savedAt: z.string().max(40),
  /** The attempt's track and (for chapter practice) chapter, so Revise shows a bookmark only in its own context. */
  trackCode: z.string().max(20).optional(),
  chapterCode: z.string().max(80).nullable().optional(),
});
export type Bookmark = z.infer<typeof bookmarkSchema>;

const reportSchema = z.object({
  attemptQuestionId: z.string().min(1).max(64),
  attemptId: z.string().min(1).max(64),
  reason: z.enum(["wrong_answer", "unclear", "typo", "out_of_syllabus", "other"]),
  note: z.string().max(500),
  savedAt: z.string().max(40),
});
export type ProblemReport = z.infer<typeof reportSchema>;

export const REPORT_REASONS: Record<ProblemReport["reason"], string> = {
  wrong_answer: "The answer key looks wrong",
  unclear: "The question is unclear",
  typo: "Typing or formatting mistake",
  out_of_syllabus: "Not in my syllabus",
  other: "Something else",
};

const prefsSchema = z.object({
  weeklyTarget: z.number().int().min(1).max(7),
  remindStudyDays: z.boolean(),
  remindUnfinished: z.boolean(),
});
export type StudyPrefs = z.infer<typeof prefsSchema>;
export const DEFAULT_PREFS: StudyPrefs = {
  weeklyTarget: 4,
  remindStudyDays: false,
  remindUnfinished: true,
};

export const LOCAL_KEYS = {
  bookmarks: "eie:bookmarks",
  reports: "eie:reports",
  prefs: "eie:prefs",
} as const;
const KEYS = LOCAL_KEYS;
const MAX_ITEMS = 200;

function readList<T>(store: KeyValueStore, key: string, schema: z.ZodType<T>): T[] {
  try {
    return parseList(store.getItem(key), schema);
  } catch {
    return [];
  }
}

function parseList<T>(raw: string | null, schema: z.ZodType<T>): T[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.flatMap((v) => {
      const p = schema.safeParse(v);
      return p.success ? [p.data] : [];
    });
  } catch {
    return [];
  }
}

function writeList<T>(store: KeyValueStore, key: string, list: readonly T[]) {
  try {
    store.setItem(key, JSON.stringify(list.slice(-MAX_ITEMS)));
  } catch {
    // Full or blocked storage: nothing to do; the UI says it is device-only.
  }
}

export const readBookmarks = (store: KeyValueStore) =>
  readList(store, KEYS.bookmarks, bookmarkSchema);
/** Bookmarks from the raw stored value (for components that subscribe to storage). */
export const parseBookmarks = (raw: string | null) => parseList(raw, bookmarkSchema);

export function isBookmarked(store: KeyValueStore, attemptQuestionId: string): boolean {
  return readBookmarks(store).some((b) => b.attemptQuestionId === attemptQuestionId);
}

/** Adds or removes a bookmark; returns whether it is now bookmarked. */
export function toggleBookmark(store: KeyValueStore, bookmark: Bookmark): boolean {
  const list = readBookmarks(store);
  if (list.some((b) => b.attemptQuestionId === bookmark.attemptQuestionId)) {
    writeList(
      store,
      KEYS.bookmarks,
      list.filter((b) => b.attemptQuestionId !== bookmark.attemptQuestionId),
    );
    return false;
  }
  const parsed = bookmarkSchema.safeParse(bookmark);
  if (!parsed.success) return false;
  writeList(store, KEYS.bookmarks, [...list, parsed.data]);
  return true;
}

export const readReports = (store: KeyValueStore) => readList(store, KEYS.reports, reportSchema);

export function saveReport(store: KeyValueStore, report: ProblemReport): boolean {
  const parsed = reportSchema.safeParse(report);
  if (!parsed.success) return false;
  writeList(store, KEYS.reports, [...readReports(store), parsed.data]);
  return true;
}

export function readPrefs(store: KeyValueStore): StudyPrefs {
  try {
    return parsePrefs(store.getItem(KEYS.prefs));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Study preferences from the raw stored value; defaults when missing or invalid. */
export function parsePrefs(raw: string | null): StudyPrefs {
  try {
    const p = prefsSchema.safeParse(JSON.parse(raw ?? "null"));
    return p.success ? p.data : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(store: KeyValueStore, prefs: StudyPrefs): boolean {
  const parsed = prefsSchema.safeParse(prefs);
  if (!parsed.success) return false;
  try {
    store.setItem(KEYS.prefs, JSON.stringify(parsed.data));
    return true;
  } catch {
    return false;
  }
}

/** Removes every device-local item (Settings › Privacy). */
export function clearLocalData(store: KeyValueStore) {
  for (const key of Object.values(KEYS)) store.removeItem(key);
}
