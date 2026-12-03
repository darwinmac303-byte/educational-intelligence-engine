#!/usr/bin/env node
/**
 * SessionStart: tells Claude the branch, whether dependencies are installed
 * (fresh worktrees have no node_modules) and whether the local Supabase
 * stack is running, so it picks the right commands without probing.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { git } from "../../scripts/guardrails/git.mjs";
import { readInput, repoRoot } from "./lib.mjs";

const input = readInput();
const root = repoRoot(input);
const branch = (git(["branch", "--show-current"], root) ?? "unknown").trim() || "detached HEAD";
const lines = [`EIE session: branch ${branch}.`];
if (["main", "master"].includes(branch))
  lines.push("You are on main: create a feature branch before committing (CLAUDE.md §7).");
if (!existsSync(path.join(root, "node_modules")))
  lines.push("node_modules is missing (new clone or worktree): run `npm ci` before npm scripts.");
if (!existsSync(path.join(root, ".env.local")))
  lines.push(
    "No .env.local: copy .env.example and fill it from `npx supabase status -o env` before running the app.",
  );
lines.push("Procedures: .claude/skills/; agents: .claude/agents/; guide: docs/CLAUDE_CODE.md.");
process.stdout.write(lines.join("\n"));
