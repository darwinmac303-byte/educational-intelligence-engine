/**
 * Bridge between the review store and the Knowledge Layer:
 * - `knowledgeSet` turns Knowledge Layer entries into a `knowledge_entry`
 *   review set, each item bound to the entry's version and content hash;
 * - `reviewRecords` turns completed reviews and owner rulings into the review
 *   records an entry's `reviews` list holds (the format
 *   scripts/knowledge-review-stub.ts prints), for the owner to commit.
 *   Agents never commit them (scripts/guardrails/knowledge-reviews.mjs).
 */
import { stringify } from "yaml";
import type { Envelope } from "../knowledge/schema.ts";
import { entryContentHash } from "../knowledge/hash.ts";
import { countedReviewers, incomplete, involvedIn, responsesFor, settlingRuling } from "./core.ts";
import type { Assignment, Form, Item, Registry, ReviewSet, Ruling } from "./schema.ts";

type Subject = Item["subject"];

/** The subject that reviews an entry, from its id or its own subject field. */
export function entrySubject(e: Envelope): Subject | null {
  const own = (e as { subject?: unknown }).subject;
  if (own === "physics" || own === "chemistry" || own === "mathematics" || own === "biology")
    return own;
  const parts = e.id.split(".");
  const p = parts[0] === "misc" || parts[0] === "fact" ? parts[1] : parts[0];
  const map: Record<string, Subject> = {
    phy: "physics",
    che: "chemistry",
    mat: "mathematics",
    bio: "biology",
    // Constants are checked by physics reviewers, atomic weights by chemistry reviewers.
    const: "physics",
    elem: "chemistry",
  };
  return p ? (map[p] ?? null) : null;
}

/**
 * What a reviewer judges: the entry without status, reviews or its author
 * (the source and citation stay: checking them is part of the review).
 */
export function entryPrompt(e: Envelope): string {
  const rest = Object.fromEntries(
    Object.entries(e)
      .filter(([k]) => k !== "status" && k !== "reviews")
      .map(([k, v]) =>
        k === "provenance" && v && typeof v === "object"
          ? [k, Object.fromEntries(Object.entries(v).filter(([pk]) => pk !== "author"))]
          : [k, v],
      ),
  );
  return "```yaml\n" + stringify(rest).trimEnd() + "\n```";
}

export function knowledgeSet(
  entries: readonly Envelope[],
  opts: { id: string; description: string; sources?: readonly string[] },
): { set: ReviewSet; skipped: { id: string; why: string }[] } {
  const skipped: { id: string; why: string }[] = [];
  const items: Item[] = [];
  for (const e of entries) {
    if (opts.sources && !opts.sources.includes(e.provenance.source)) {
      skipped.push({ id: e.id, why: `source ${e.provenance.source} not selected` });
      continue;
    }
    const subject = entrySubject(e);
    if (!subject) {
      skipped.push({ id: e.id, why: "no subject can be derived; review it by hand" });
      continue;
    }
    items.push({
      id: e.id,
      version: e.version,
      subject,
      author: e.provenance.author,
      prompt: entryPrompt(e),
      key: {},
      entryHash: entryContentHash(e),
    });
  }
  return {
    set: {
      kind: "eie-review-set",
      id: opts.id,
      setKind: "knowledge_entry",
      capability: "knowledge",
      description: opts.description,
      synthetic: false,
      labelFields: [],
      items,
    },
    skipped,
  };
}

export type ReviewRecord = {
  entry: string;
  reviewer: string;
  version: number;
  contentHash: string;
  outcome: "accept" | "reject" | "revise";
  date: string;
  note: string;
};

/**
 * One record per complete review and per owner ruling, for the item's current
 * version. Incomplete reviews produce nothing. The owner checks and commits
 * them; `npm run data:validate` then applies the status rules.
 */
export function reviewRecords(
  set: ReviewSet,
  registry: Registry,
  assignments: readonly Assignment[],
  forms: readonly Form[],
  rulings: readonly Ruling[],
  dateOf: (reviewer: string) => string,
  allForms: readonly Form[] = forms,
): ReviewRecord[] {
  if (set.setKind !== "knowledge_entry") return [];
  const out: ReviewRecord[] = [];
  for (const item of set.items) {
    if (!item.entryHash) continue;
    const { counted } = countedReviewers(item, registry, assignments);
    for (const { by, r } of responsesFor(item, forms, "reviewer", set)) {
      if (!counted.includes(by) || incomplete(set, r).length > 0 || !r.decision) continue;
      out.push({
        entry: item.id,
        reviewer: by,
        version: item.version,
        contentHash: item.entryHash,
        outcome: r.decision,
        date: dateOf(by),
        note: r.reason,
      });
    }
    // Only a ruling that settles the item under the same rules as nextSteps.
    const { ruling } = settlingRuling(
      set,
      registry,
      item,
      rulings,
      involvedIn(item, assignments, allForms),
    );
    if (ruling)
      out.push({
        entry: item.id,
        reviewer: ruling.adjudicator,
        version: item.version,
        contentHash: item.entryHash,
        outcome: ruling.decision,
        date: ruling.ruledOn,
        note: `adjudication: ${ruling.reason}`,
      });
  }
  return out;
}
