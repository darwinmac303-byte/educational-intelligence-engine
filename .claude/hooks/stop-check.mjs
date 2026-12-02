#!/usr/bin/env node
/**
 * Stop: before Claude finishes, checks the uncommitted work for secrets and
 * for the doc duties that CLAUDE.md §9 makes mandatory (a migration needs a
 * schema doc update and a pgTAP test; a dependency needs an ADR line).
 * Blocks once with the list; never loops (stop_hook_active).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { dependenciesChanged, docDuties } from "../../scripts/guardrails/files.mjs";
import { git, uncommittedFiles } from "../../scripts/guardrails/git.mjs";
import { findSecrets } from "../../scripts/guardrails/secrets.mjs";
import { readInput, repoRoot } from "./lib.mjs";

const input = readInput();
if (input.stop_hook_active) process.exit(0);
const root = repoRoot(input);
const changed = uncommittedFiles(root);
if (changed.length === 0) process.exit(0);

const problems = [];
for (const f of changed) {
  let text;
  try {
    text = readFileSync(path.join(root, f), "utf8");
  } catch {
    continue; // deleted or unreadable
  }
  if (text.length > 2_000_000) continue;
  const found = findSecrets(text);
  if (found.length)
    problems.push(
      `${f}: possible secret (${found.map((s) => `${s.rule}, line ${s.line}`).join("; ")})`,
    );
}

let depsChanged = false;
if (changed.includes("package.json")) {
  const before = git(["show", "HEAD:package.json"], root);
  let after = null;
  try {
    after = readFileSync(path.join(root, "package.json"), "utf8");
  } catch {}
  depsChanged = dependenciesChanged(before, after);
}
const { errors } = docDuties(changed, { dependenciesChanged: depsChanged });
problems.push(...errors);

if (problems.length) {
  process.stdout.write(
    JSON.stringify({
      decision: "block",
      reason: `[EIE stop check] Uncommitted work has problems to fix before finishing (or explain why they do not apply):\n- ${problems.join("\n- ")}`,
    }),
  );
}
