#!/usr/bin/env node
/** PreToolUse(Bash): blocks merges, pushes to main, deploys, hosted-DB and paid actions. */
import { checkCommand } from "../../scripts/guardrails/commands.mjs";
import { git } from "../../scripts/guardrails/git.mjs";
import { decide, readInput, repoRoot } from "./lib.mjs";

const input = readInput();
const root = repoRoot(input);
const currentBranch = (git(["branch", "--show-current"], root) ?? "").trim() || null;
const verdict = checkCommand(String(input.tool_input?.command ?? ""), {
  currentBranch,
  repoRoot: root,
});
if (verdict) decide(verdict.decision, `${verdict.reason} (rule: ${verdict.rule})`);
