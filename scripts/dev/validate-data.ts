/**
 * Data validation pipeline (no database needed). Run in CI and locally:
 *
 *   node scripts/dev/validate-data.ts      (npm run data:validate)
 *
 * 1. Question fixtures: schema, intake checks (keys recomputed from reference
 *    solutions), unique codes, explicit per-track topics, and content policy:
 *    fixtures are synthetic, so they never cite an official paper/year
 *    (CLAUDE.md §5.5, docs/CONTENT_PIPELINE.md §1).
 * 2. Syllabus maps (eval/syllabus/*.yaml, when present): schema and sources.
 * 3. Evaluation fixtures (eval/fixtures/*.yaml): parse.
 * 4. Knowledge Layer (knowledge/*.yaml): schemas, cross-references,
 *    dimensions, per-track maps against each track's syllabus, review rules.
 *
 * Prints every problem; exit 1 if any.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { checkKnowledge } from "../../src/server/knowledge/check.ts";
import { knowledgeContext, loadKnowledge } from "../../src/server/knowledge/load.ts";
import { syllabusMapSchema } from "../../src/lib/curriculum/syllabus-map.ts";
import { prepareQuestion } from "../../src/server/questions/prepare.ts";
import { fixtureFileSchema } from "../../src/server/questions/schemas.ts";

const problems: string[] = [];
const notes: string[] = [];

// Phrases that would present a synthetic item as an official exam question.
const OFFICIAL_CLAIM =
  /\b(?:(?:JEE\s*(?:Main|Advanced|Adv)|NEET(?:[-\s]?UG)?|AIEEE|IIT[-\s]?JEE|CBSE(?:\s+board)?)\s*[-,(]?\s*(?:19|20)\d{2}|previous[-\s]year(?:\s+question)?|\bPYQ\b|official\s+(?:exam\s+)?question)/i;

// ------------------------------------------------------------ 1. Questions
const FIXTURES = "supabase/seed/fixtures/questions.yaml";
const raw = readFileSync(FIXTURES, "utf8");
if (!/SYNTHETIC/.test(raw.split("\n").slice(0, 5).join("\n")))
  problems.push(
    `${FIXTURES}: the header must say the items are SYNTHETIC (non-production seed data).`,
  );
const parsed = fixtureFileSchema.safeParse(parse(raw));
if (!parsed.success) {
  for (const i of parsed.error.issues)
    problems.push(`${FIXTURES}: ${i.path.join(".")}: ${i.message}`);
} else {
  const codes = new Set<string>();
  let unverified = 0;
  for (const q of parsed.data.questions) {
    if (codes.has(q.code)) problems.push(`${q.code}: duplicate code`);
    codes.add(q.code);
    if (Object.values(q.tracks).includes("auto"))
      problems.push(`${q.code}: fixtures name their topics explicitly`);
    const text = [q.stem, q.explanation, ...Object.values(q.options ?? {})].join("\n");
    if (OFFICIAL_CLAIM.test(text))
      problems.push(
        `${q.code}: text cites an official paper or year; synthetic items never claim to be official`,
      );
    if (!q.solution) unverified += 1;
    const r = prepareQuestion(q);
    if (!r.ok) problems.push(`${q.code}: ${r.issues.map((i) => i.message).join("; ")}`);
  }
  notes.push(
    `${parsed.data.questions.length} question fixtures; ${unverified} have no reference solution (keys unverified, need human review).`,
  );
}

// ------------------------------------------------------------ 2. Syllabus maps
const SYL = "eval/syllabus";
if (existsSync(SYL)) {
  for (const f of readdirSync(SYL).filter((x) => /\.ya?ml$/.test(x))) {
    const r = syllabusMapSchema.safeParse(parse(readFileSync(`${SYL}/${f}`, "utf8")));
    if (!r.success)
      for (const i of r.error.issues)
        problems.push(`${SYL}/${f}: ${i.path.join(".")}: ${i.message}`);
  }
  notes.push("Syllabus maps checked against the schema.");
} else {
  notes.push("eval/syllabus/ is not on this branch; syllabus maps not checked.");
}

// ------------------------------------------------------------ 3. Eval fixtures
for (const f of readdirSync("eval/fixtures").filter((x) => /\.ya?ml$/.test(x))) {
  try {
    parse(readFileSync(`eval/fixtures/${f}`, "utf8"));
  } catch (e) {
    problems.push(`eval/fixtures/${f}: ${(e as Error).message}`);
  }
}

// ------------------------------------------------------------ 4. Knowledge Layer
const knowledge = loadKnowledge();
if (!knowledge.ok) {
  problems.push(...knowledge.problems);
} else {
  const report = checkKnowledge(knowledge.base, knowledgeContext());
  for (const i of report.issues) {
    const line = `knowledge ${i.id}: ${i.message}`;
    if (i.severity === "error") problems.push(line);
    else notes.push(`warning: ${line}`);
  }
  const entries = report.effectiveUses.size;
  const displayable = [...report.effectiveUses.values()].filter((u) =>
    u.includes("display"),
  ).length;
  notes.push(
    `Knowledge Layer ${knowledge.version}: ${entries} entries checked; ${displayable} may be displayed under an active licence.`,
  );
}

for (const n of notes) console.log(n);
if (problems.length > 0) {
  console.error(`\n${problems.length} data problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Data validation passed.");
