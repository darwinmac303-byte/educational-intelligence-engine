/**
 * Builds supabase/seed/knowledge.sql from knowledge/*.yaml after running
 * every Knowledge Layer check. Refuses to write if any check fails.
 *
 *   node scripts/build-knowledge-seed.ts          (npm run knowledge:seed)
 *   node scripts/build-knowledge-seed.ts --check  (exit 1 if the seed is stale)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkKnowledge } from "../src/server/knowledge/check.ts";
import { knowledgeContext, loadKnowledge } from "../src/server/knowledge/load.ts";
import { buildKnowledgeSeed } from "../src/server/knowledge/seed-sql.ts";

const OUT = "supabase/seed/knowledge.sql";
const loaded = loadKnowledge();
if (!loaded.ok) {
  console.error(loaded.problems.join("\n"));
  process.exit(1);
}
const report = checkKnowledge(loaded.base, knowledgeContext());
const errors = report.issues.filter((i) => i.severity === "error");
if (errors.length) {
  console.error(errors.map((i) => `${i.id}: ${i.message}`).join("\n"));
  process.exit(1);
}
const sql = buildKnowledgeSeed(loaded.base, report.effectiveUses, loaded.version);
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {
    // missing counts as stale
  }
  if (current !== sql) {
    console.error(`${OUT} is out of date; run npm run knowledge:seed`);
    process.exit(1);
  }
  console.log(`${OUT} is current (knowledge version ${loaded.version}).`);
} else {
  writeFileSync(OUT, sql);
  console.log(`wrote ${OUT} (knowledge version ${loaded.version})`);
}
