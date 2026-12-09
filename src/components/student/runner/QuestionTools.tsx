"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import {
  LOCAL_KEYS,
  REPORT_REASONS,
  parseBookmarks,
  saveReport,
  toggleBookmark,
  type ProblemReport,
} from "@/lib/student/local-store";
import { notifyStorageChange, useStorageItem } from "../useStorageItem";
import { Dialog } from "./Dialog";

/**
 * Bookmark and "report a problem" for one question. Both are kept on this
 * device only until the Stage 6 tables exist, and the UI says so.
 */
export function QuestionTools({
  attemptId,
  attemptQuestionId,
  position,
  title,
  excerpt,
  trackCode,
  chapterCode,
}: {
  trackCode: string;
  chapterCode: string | null;
  attemptId: string;
  attemptQuestionId: string;
  position: number;
  title: string;
  excerpt: string;
}) {
  const raw = useStorageItem("local", LOCAL_KEYS.bookmarks);
  const saved = parseBookmarks(raw ?? null).some((b) => b.attemptQuestionId === attemptQuestionId);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState<ProblemReport["reason"]>("wrong_answer");
  const [note, setNote] = useState("");
  // A message belongs to the question it was about, so it clears when the question changes.
  const [status, setStatus] = useState<{ id: string; text: string }>({ id: "", text: "" });
  const message = status.id === attemptQuestionId ? status.text : "";
  const setMessage = (text: string) => setStatus({ id: attemptQuestionId, text });

  return (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        aria-pressed={saved}
        onClick={() => {
          const now = toggleBookmark(window.localStorage, {
            attemptQuestionId,
            attemptId,
            position,
            title,
            excerpt: excerpt.slice(0, 157) + (excerpt.length > 157 ? "…" : ""),
            savedAt: new Date().toISOString(),
            trackCode,
            chapterCode,
          });
          notifyStorageChange();
          setMessage(now ? "Bookmarked on this device." : "Bookmark removed.");
        }}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        <Icon name="bookmark" className={`h-4 w-4 ${saved ? "fill-current text-accent" : ""}`} />
        {saved ? "Bookmarked" : "Bookmark"}
      </button>
      <button
        type="button"
        onClick={() => setReportOpen(true)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        <Icon name="flag" className="h-4 w-4" /> Report a problem
      </button>
      <span role="status" className="text-xs text-ink-muted">
        {message}
      </span>
      <Dialog
        open={reportOpen}
        title="Report a problem"
        onClose={() => setReportOpen(false)}
        labelledBy={`report-${attemptQuestionId}`}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const ok = saveReport(window.localStorage, {
              attemptQuestionId,
              attemptId,
              reason,
              note: note.trim(),
              savedAt: new Date().toISOString(),
            });
            setReportOpen(false);
            setNote("");
            setMessage(ok ? "Report saved on this device." : "Could not save the report.");
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-ink">
              What is wrong with question {position}?
            </legend>
            {Object.entries(REPORT_REASONS).map(([value, text]) => (
              <label key={value} className="flex min-h-10 items-center gap-2.5 text-sm text-ink">
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value as ProblemReport["reason"])}
                  className="h-4 w-4 accent-[var(--color-brand)]"
                />
                {text}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1">
            <label htmlFor={`note-${attemptQuestionId}`} className="text-sm font-medium text-ink">
              Details (optional)
            </label>
            <textarea
              id={`note-${attemptQuestionId}`}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-base text-ink"
            />
          </div>
          <p className="text-xs text-ink-muted">
            Reports are kept on this device for now. Sending them to the content team is not built
            yet.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save report</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
