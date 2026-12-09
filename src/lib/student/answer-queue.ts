/**
 * Offline answer queue for the exam and practice runners (S-17). When a save
 * fails because the device is offline, the latest answer for that question
 * is kept on the device and sent again later. Only the newest save per
 * question is kept; the server also ignores any save whose clientSeq is not
 * newer than the one it holds, so a late retry can never overwrite a newer
 * answer.
 */
import { z } from "zod";

export const savePayloadSchema = z
  .object({
    selected: z.array(z.string().max(1)).max(8),
    text: z.string().max(100),
    markedForReview: z.boolean(),
    timeSpentMs: z.number().int().min(0).max(86_400_000),
    clientSeq: z.number().int().min(0),
    answeredAt: z.string(),
  })
  .strict();
export type SavePayload = z.infer<typeof savePayloadSchema>;

export const pendingSaveSchema = z
  .object({
    questionId: z
      .string()
      .uuid()
      .or(z.string().regex(/^demo-[a-z0-9-]+$/)),
    payload: savePayloadSchema,
  })
  .strict();
export type PendingSave = z.infer<typeof pendingSaveSchema>;

/** Adds a save, replacing any older one for the same question. */
export function enqueue(queue: readonly PendingSave[], item: PendingSave): PendingSave[] {
  const existing = queue.find((q) => q.questionId === item.questionId);
  if (existing && existing.payload.clientSeq >= item.payload.clientSeq) return [...queue];
  return [...queue.filter((q) => q.questionId !== item.questionId), item];
}

/** Removes a question's save once the server has stored that save or a newer one. */
export function acknowledge(
  queue: readonly PendingSave[],
  questionId: string,
  clientSeq: number,
): PendingSave[] {
  return queue.filter((q) => !(q.questionId === questionId && q.payload.clientSeq <= clientSeq));
}

/** Parses a stored queue, dropping anything malformed. */
export function parseQueue(raw: string | null): PendingSave[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((v) => {
      const p = pendingSaveSchema.safeParse(v);
      return p.success ? [p.data] : [];
    });
  } catch {
    return [];
  }
}

const SEQ_EPOCH = Date.UTC(2026, 0, 1);

/**
 * The next clientSeq: tenths of a second since 2026, and always above the
 * previous one, so it keeps growing across reloads of the same attempt.
 */
export function nextClientSeq(previous: number, nowMs: number): number {
  return Math.max(previous + 1, Math.floor((nowMs - SEQ_EPOCH) / 100));
}
