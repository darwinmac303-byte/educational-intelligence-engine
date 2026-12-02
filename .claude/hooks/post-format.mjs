#!/usr/bin/env node
/**
 * PostToolUse(Edit|Write|MultiEdit): formats the file that was just written
 * with the repository's own formatter (Prettier; Ruff for eval/ Python), so
 * `npm run format:check` and the eval CI never fail on formatting.
 * Never blocks; a formatter error is reported back as context.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { readInput, relativeTo, rootForFile } from "./lib.mjs";

const input = readInput();
const file = input.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);
const root = rootForFile(file, input);
const rel = relativeTo(root, file);
if (rel.startsWith("..")) process.exit(0);

function run(cmd, args) {
  try {
    execFileSync(cmd, args, { cwd: root, stdio: ["ignore", "ignore", "pipe"], timeout: 30_000 });
    return null;
  } catch (e) {
    return String(e.stderr ?? e.message).slice(0, 2000);
  }
}

let problem = null;
if (/^eval\/.+\.py$/.test(rel)) {
  const ruff = [path.join(root, "eval/.venv/bin/ruff"), "ruff"].find(
    (r) => r === "ruff" || existsSync(r),
  );
  problem = run(ruff, ["format", "--quiet", rel]);
  if (problem && /ENOENT/.test(problem)) problem = null; // Ruff not installed here; CI checks it.
} else if (/\.(ts|tsx|mjs|cjs|js|jsx|json|jsonc|css|ya?ml)$/.test(rel)) {
  const prettier = path.join(root, "node_modules/.bin/prettier");
  if (!existsSync(prettier)) process.exit(0); // npm ci has not run; CI checks formatting.
  problem = run(prettier, ["--write", "--log-level", "warn", rel]); // honours .prettierignore
}
if (problem) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: `[EIE format hook] Could not format ${rel}; it probably has a syntax error:\n${problem}`,
      },
    }),
  );
}
