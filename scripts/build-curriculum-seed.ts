/**
 * Builds supabase/seed/curriculum.sql from syllabus maps.
 *
 *   node scripts/build-curriculum-seed.ts eval/syllabus/cbse.yaml eval/syllabus/jee_main.yaml eval/syllabus/neet.yaml
 *
 * Synthetic maps are refused: the seed only carries maps extracted from
 * official documents (with their hashes), in the status the map records.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { parse } from "yaml";
import { buildCurriculumSeed } from "../src/lib/curriculum/seed-sql.ts";
import { syllabusMapSchema } from "../src/lib/curriculum/syllabus-map.ts";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: build-curriculum-seed.ts MAP.yaml [MAP.yaml ...]");
  process.exit(2);
}

const maps = files.map((file) => {
  const raw: unknown = parse(readFileSync(file, "utf8"));
  const map = syllabusMapSchema.parse(raw);
  if (map.synthetic) throw new Error(`${file}: synthetic maps cannot seed the curriculum`);
  return map;
});
const provenance = files.map((file) => ({
  file: `eval/syllabus/${basename(file)}`,
  sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
}));

writeFileSync("supabase/seed/curriculum.sql", buildCurriculumSeed(maps, provenance));
console.log(`wrote supabase/seed/curriculum.sql from ${maps.length} map(s)`);
