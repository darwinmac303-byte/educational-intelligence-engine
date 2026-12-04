/**
 * Append-only audit log for a review store: one JSON object per line, each
 * carrying the SHA-256 of the previous line, so an edited, removed or
 * reordered entry breaks the chain and `verifyChain` reports where.
 * It is tamper-evident, not tamper-proof: the owner keeps the store and can
 * rewrite it, but cannot do so without the chain showing it (unless the whole
 * tail is rewritten, which a committed head hash in git also catches).
 */
import { createHash } from "node:crypto";
import { canonical } from "../knowledge/hash.ts";

export type AuditEvent = {
  /** What happened: "set.added", "assigned", "form.collected", "ruling.recorded", "set.frozen", … */
  action: string;
  /** Who did it: "owner", a reviewer id, or "tool" for mechanical steps the owner ran. */
  actor: string;
  at: string;
  set?: string;
  items?: string[];
  /** Hashes or counts only. Never item text, answers or personal data. */
  detail?: Record<string, string | number | boolean>;
};

export type AuditLine = AuditEvent & { seq: number; prev: string; hash: string };

export const GENESIS = "0".repeat(64);

function lineHash(e: Omit<AuditLine, "hash">): string {
  return createHash("sha256").update(canonical(e)).digest("hex");
}

/** The next line to append after `last` (or the first line of a new log). */
export function nextLine(last: AuditLine | null, event: AuditEvent): AuditLine {
  const body = { ...event, seq: last ? last.seq + 1 : 1, prev: last ? last.hash : GENESIS };
  return { ...body, hash: lineHash(body) };
}

/** Problems in a log, in order (empty = intact). */
export function verifyChain(lines: readonly AuditLine[]): string[] {
  const problems: string[] = [];
  let prev = GENESIS;
  for (const [i, line] of lines.entries()) {
    const { hash, ...body } = line;
    if (line.seq !== i + 1) problems.push(`line ${i + 1}: sequence ${line.seq}, expected ${i + 1}`);
    if (line.prev !== prev) problems.push(`line ${i + 1}: does not follow the previous line`);
    if (lineHash(body) !== hash) problems.push(`line ${i + 1}: content does not match its hash`);
    prev = hash;
  }
  return problems;
}
