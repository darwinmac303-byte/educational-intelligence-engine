/** Shared plumbing for the EIE Claude Code hooks (docs/CLAUDE_CODE.md). */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { git } from "../../scripts/guardrails/git.mjs";

export function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

/** Repository root for this hook call: the git top level of the session's cwd. */
export function repoRoot(input) {
  const cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  return (git(["rev-parse", "--show-toplevel"], cwd) ?? cwd).trim();
}

/**
 * Repository root that contains a file: the git top level of its nearest
 * existing directory. Correct for files inside other worktrees, which have
 * their own top level.
 */
export function rootForFile(file, input) {
  let dir = path.dirname(path.isAbsolute(file) ? file : path.join(repoRoot(input), file));
  while (!existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return (git(["rev-parse", "--show-toplevel"], dir) ?? repoRoot(input)).trim();
}

export function relativeTo(root, file) {
  const abs = path.isAbsolute(file) ? file : path.join(root, file);
  return path.relative(root, abs).split(path.sep).join("/");
}

/** PreToolUse decision (deny | ask) with a reason Claude and the person see. */
export function decide(decision, reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: decision,
        permissionDecisionReason: `[EIE guardrail] ${reason}`,
      },
    }),
  );
  process.exit(0);
}
