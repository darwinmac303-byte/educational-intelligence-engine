/**
 * Content hash of a Knowledge Layer entry: everything a reviewer judges,
 * i.e. the entry without its `status` and `reviews`. A review records the
 * hash it saw, so any later edit to the entry voids the review.
 */
import { createHash } from "node:crypto";

/** Canonical JSON: keys sorted, undefined dropped. Shared with the review store. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

export function entryContentHash(entry: object): string {
  const rest = Object.fromEntries(
    Object.entries(entry).filter(([k]) => k !== "status" && k !== "reviews"),
  );
  return createHash("sha256").update(canonical(rest)).digest("hex");
}
