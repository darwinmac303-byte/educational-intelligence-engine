"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { savedInContext } from "@/lib/student/activity";
import { formatDate } from "@/lib/student/format";
import { LOCAL_KEYS, parseBookmarks, toggleBookmark } from "@/lib/student/local-store";
import { notifyStorageChange, useStorageItem } from "./useStorageItem";

/**
 * Bookmarks saved on this device for one study context. Device-local until
 * the Stage 6 bookmarks table exists (integration point: src/lib/student/local-store.ts).
 */
export function BookmarkList({
  trackCode,
  chapterCodes,
}: {
  trackCode: string;
  chapterCodes: readonly string[];
}) {
  const raw = useStorageItem("local", LOCAL_KEYS.bookmarks);
  const [message, setMessage] = useState("");
  const items = useMemo(
    () =>
      raw === undefined
        ? null
        : savedInContext(parseBookmarks(raw), { trackCode }, new Set(chapterCodes)).sort((a, b) =>
            b.savedAt.localeCompare(a.savedAt),
          ),
    [raw, trackCode, chapterCodes],
  );

  if (items === null) return <p className="text-sm text-ink-muted">Loading bookmarks…</p>;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-muted">
        Bookmarks are kept in this browser only, so they do not appear on your other devices yet.
      </p>
      <span role="status" className="sr-only">
        {message}
      </span>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-muted px-4 py-6 text-center text-sm text-ink-muted">
          No bookmarks for this exam yet. Use Bookmark on a question during practice or review to
          save it here.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {items.map((b) => (
            <li
              key={b.attemptQuestionId}
              className="flex items-start justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <Link
                  href={`/attempts/${b.attemptId}/review#q-${b.position}`}
                  className="line-clamp-2 font-serif text-[0.95rem] leading-6 text-ink hover:text-brand hover:underline"
                >
                  {b.excerpt || `Question ${b.position}`}
                </Link>
                <span className="text-xs text-ink-muted">
                  {b.title} · Question {b.position} · saved {formatDate(b.savedAt)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  toggleBookmark(window.localStorage, b);
                  notifyStorageChange();
                  setMessage("Bookmark removed.");
                }}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <Icon name="x" className="h-4 w-4" />
                <span>Remove</span>
                <span className="sr-only"> bookmark for question {b.position}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
