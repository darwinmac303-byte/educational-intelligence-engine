/**
 * Prints the review record a human reviewer adds to an entry's `reviews`,
 * bound to the entry's current version and content hash. For people only:
 * agents never add review records (scripts/guardrails/knowledge-reviews.mjs).
 *
 *   node scripts/knowledge-review-stub.ts <entry-id> <reviewer:id|owner> <accept|reject|revise>
 */
import { allEntries } from "../src/server/knowledge/check.ts";
import { entryContentHash } from "../src/server/knowledge/hash.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";

const [id, reviewer, outcome] = process.argv.slice(2);
if (!id || !reviewer || !["accept", "reject", "revise"].includes(outcome ?? "")) {
  console.error(
    "usage: knowledge-review-stub.ts <entry-id> <reviewer:id|owner> <accept|reject|revise>",
  );
  process.exit(2);
}
const loaded = loadKnowledge();
if (!loaded.ok) {
  console.error(loaded.problems.join("\n"));
  process.exit(1);
}
const entry = allEntries(loaded.base).find((e) => e.id === id);
if (!entry) {
  console.error(`no entry ${id}`);
  process.exit(1);
}
const date = new Date().toISOString().slice(0, 10);
console.log(`- reviewer: ${reviewer}
  version: ${entry.version}
  contentHash: ${entryContentHash(entry)}
  outcome: ${outcome}
  date: ${date}
  note: ""`);
