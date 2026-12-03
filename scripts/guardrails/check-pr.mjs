#!/usr/bin/env node
/**
 * PR guardrails (CI and local): secrets, forbidden files, applied-migration
 * edits and mechanical doc duties for the files a branch changes.
 *
 *   node scripts/guardrails/check-pr.mjs [--base <ref>]   (default: origin/main)
 *
 * Exit 1 on an error; warnings are printed but do not fail.
 */
import { existsSync, readFileSync } from "node:fs";
import { dependenciesChanged, docDuties, MIGRATION_NAME } from "./files.mjs";
import { changedSince, existsOnRef, git, mainRef } from "./git.mjs";
import { findSecrets, forbiddenPath } from "./secrets.mjs";

const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const base = baseIdx >= 0 ? args[baseIdx + 1] : mainRef(process.cwd());
if (!base) {
  console.error("No base ref: pass --base <ref> (fetch origin/main first in CI).");
  process.exit(2);
}
const changed = changedSince(base, process.cwd());
if (changed === null) {
  console.error(`Cannot diff against ${base}; is it fetched?`);
  process.exit(2);
}

const errors = [];
const warnings = [];
const main = mainRef(process.cwd());
for (const f of changed) {
  const present = existsSync(f);
  if (present) {
    const why = forbiddenPath(f);
    if (why) errors.push(`${f}: must not be committed (${why}).`);
    let text = "";
    try {
      text = readFileSync(f, "utf8");
    } catch {}
    for (const s of findSecrets(text)) errors.push(`${f}:${s.line}: possible secret (${s.rule}).`);
  }
  if (f.startsWith("supabase/migrations/")) {
    if (present && !MIGRATION_NAME.test(f))
      errors.push(`${f}: migration name must be YYYYMMDDHHMMSS_snake_case.sql.`);
    if (main && existsOnRef(main, f, process.cwd())) {
      const before = git(["show", `${main}:${f}`]);
      const after = present ? readFileSync(f, "utf8") : null;
      if (before !== after)
        errors.push(`${f}: edits a migration already on main; add a new migration instead.`);
    }
  }
}
const depsChanged =
  changed.includes("package.json") &&
  dependenciesChanged(
    git(["show", `${base}:package.json`]),
    existsSync("package.json") ? readFileSync("package.json", "utf8") : null,
  );
const duties = docDuties(changed, { dependenciesChanged: depsChanged });
errors.push(...duties.errors);
warnings.push(...duties.warnings);

console.log(`Guardrails: ${changed.length} changed file(s) against ${base}.`);
for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
if (errors.length) process.exit(1);
console.log("No guardrail errors.");
