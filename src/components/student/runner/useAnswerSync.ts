"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  acknowledge,
  enqueue,
  nextClientSeq,
  parseQueue,
  type PendingSave,
  type SavePayload,
} from "@/lib/student/answer-queue";
import type { SaveOutcome, Transport } from "./transport";

const queueKey = (attemptId: string) => `eie:answers:${attemptId}`;

function readStored(attemptId: string): PendingSave[] {
  try {
    return parseQueue(window.localStorage.getItem(queueKey(attemptId)));
  } catch {
    return [];
  }
}

function writeStored(attemptId: string, queue: readonly PendingSave[]) {
  try {
    if (queue.length === 0) window.localStorage.removeItem(queueKey(attemptId));
    else window.localStorage.setItem(queueKey(attemptId), JSON.stringify(queue));
  } catch {
    // Storage full or blocked: the in-memory queue still retries this session.
  }
}

/**
 * Saves answers through a transport, in order, with a growing clientSeq.
 * Saves that fail because the device is offline go to a queue kept in
 * localStorage (one entry per question, newest wins) and are retried when
 * the browser comes back online, every 15 seconds, and before submitting.
 */
export function useAnswerSync(attemptId: string, transport: Transport, enabled: boolean) {
  const seq = useRef(0);
  const queue = useRef<PendingSave[]>([]);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);

  const setQueue = useCallback(
    (next: PendingSave[]) => {
      queue.current = next;
      writeStored(attemptId, next);
      setPending(next.length);
    },
    [attemptId],
  );

  const send = useCallback(
    async (questionId: string, payload: SavePayload): Promise<SaveOutcome> => {
      const outcome = await transport.save(questionId, payload);
      if (outcome.kind === "offline") {
        setOnline(false);
        setQueue(enqueue(queue.current, { questionId, payload }));
      } else {
        setOnline(true);
        if (outcome.kind !== "refused")
          setQueue(acknowledge(queue.current, questionId, payload.clientSeq));
      }
      return outcome;
    },
    [transport, setQueue],
  );

  /** Queue a save behind earlier ones, so saves reach the server in order. */
  const save = useCallback(
    (questionId: string, answer: Omit<SavePayload, "clientSeq" | "answeredAt">) => {
      seq.current = nextClientSeq(seq.current, Date.now());
      const payload: SavePayload = {
        ...answer,
        clientSeq: seq.current,
        answeredAt: new Date().toISOString(),
      };
      const run = chain.current.then(() => send(questionId, payload));
      chain.current = run.catch(() => undefined);
      return run;
    },
    [send],
  );

  /** Retries every queued save; resolves to the number still pending. */
  const flush = useCallback(async (): Promise<number> => {
    await chain.current;
    setPending(queue.current.length);
    for (const item of [...queue.current]) {
      const outcome = await send(item.questionId, item.payload);
      if (outcome.kind === "offline") break;
      if (outcome.kind === "refused")
        setQueue(queue.current.filter((q) => q.questionId !== item.questionId));
    }
    return queue.current.length;
  }, [send, setQueue]);

  useEffect(() => {
    if (!enabled) return;
    seq.current = nextClientSeq(0, Date.now());
    const stored = readStored(attemptId);
    if (stored.length > 0) {
      // Saves left from an earlier visit: flush shows the count and retries them.
      queue.current = stored;
      void flush();
    }
    const onOnline = () => {
      setOnline(true);
      void flush();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = window.setInterval(() => {
      if (queue.current.length > 0) void flush();
    }, 15_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
    };
  }, [attemptId, enabled, flush]);

  return { save, flush, pending, online };
}
