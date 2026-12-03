#!/usr/bin/env node
/** PreToolUse(Bash): blocks merges, pushes to main, deploys, hosted-DB and paid actions. */
import { checkCommand, writeTargets } from "../../scripts/guardrails/commands.mjs";
import { checkWritePath, guardrailSelfEdit } from "../../scripts/guardrails/files.mjs";
import { existsOnRef, git, mainRef } from "../../scripts/guardrails/git.mjs";
import { decide, readInput, relativeTo, repoRoot } from "./lib.mjs";

const input = readInput();
const root = repoRoot(input);
const currentBranch = (git(["branch", "--show-current"], root) ?? "").trim() || null;
const command = String(input.tool_input?.command ?? "");
const verdict = checkCommand(command, { currentBranch, repoRoot: root });
if (verdict?.decision === "deny") decide("deny", `${verdict.reason} (rule: ${verdict.rule})`);

// Shell writes (>, tee, sed -i, cp/mv) get the same path rules as Edit/Write.
const ref = mainRef(root);
let ask = verdict ? `${verdict.reason} (rule: ${verdict.rule})` : null;
for (const target of writeTargets(command)) {
  const rel = relativeTo(root, target);
  const problem = checkWritePath(rel, { existsOnMain: (p) => existsOnRef(ref, p, root) });
  if (problem) decide("deny", `${problem} (shell write)`);
  ask ??= guardrailSelfEdit(rel);
}
if (ask) decide("ask", ask);
