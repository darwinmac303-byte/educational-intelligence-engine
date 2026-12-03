#!/usr/bin/env node
/**
 * Merge one internal PR under the owner's standing authorization
 * (2026-12-03, docs/PHASE1_APPROVAL.md §0), after checking the
 * machine-checkable merge conditions on the exact head commit.
 *
 *   node scripts/dev/merge-pr.mjs <number> [--expect <head-sha>] [--dry-run]
 *
 * Merges with a merge commit, pinned to the checked head SHA, so a push after
 * the check makes GitHub refuse the merge. Prints the merge commit. Direct
 * `gh pr merge` / `gh api .../merge` stay blocked by the Bash guardrail.
 */
import { execFileSync } from "node:child_process";
import { evaluateMergeConditions } from "../guardrails/merge-conditions.mjs";

const args = process.argv.slice(2);
const number = Number(args[0]);
if (!Number.isInteger(number) || number <= 0) {
  console.error("usage: node scripts/dev/merge-pr.mjs <number> [--expect <sha>] [--dry-run]");
  process.exit(2);
}
const expectIdx = args.indexOf("--expect");
const expectedHeadSha = expectIdx >= 0 ? args[expectIdx + 1] : undefined;
const dryRun = args.includes("--dry-run");

const remote = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).trim();
const m = remote.match(/github\.com[/:]([^/]+)\/([^/.]+?)(\.git)?$/);
if (!m) throw new Error(`cannot read owner/repo from ${remote}`);
const repo = `repos/${m[1]}/${m[2]}`;

const api = (path, extra = []) =>
  JSON.parse(execFileSync("gh", ["api", ...extra, path], { encoding: "utf8" }));
const pages = (path) => {
  const out = [];
  for (let page = 1; page < 50; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const batch = api(`${path}${sep}per_page=100&page=${page}`);
    const items = Array.isArray(batch) ? batch : (batch.check_runs ?? []);
    out.push(...items);
    if (items.length < 100) break;
  }
  return out;
};

// GitHub computes mergeability lazily; ask until it has an answer.
let raw = api(`${repo}/pulls/${number}`);
for (let i = 0; i < 10 && raw.mergeable === null; i++) {
  execFileSync("sleep", ["3"]);
  raw = api(`${repo}/pulls/${number}`);
}
const pr = {
  state: raw.state,
  draft: raw.draft,
  base: raw.base.ref,
  headSha: raw.head.sha,
  mergeable: raw.mergeable,
  mergeableState: raw.mergeable_state,
  labels: (raw.labels ?? []).map((l) => l.name),
};
const checkRuns = pages(`${repo}/commits/${pr.headSha}/check-runs`).map((c) => ({
  id: c.id,
  name: c.name,
  status: c.status,
  conclusion: c.conclusion,
}));
const reviews = pages(`${repo}/pulls/${number}/reviews`).map((r) => ({
  user: r.user?.login ?? "?",
  state: r.state,
}));
const files = pages(`${repo}/pulls/${number}/files`).map((f) => ({
  filename: f.filename,
  status: f.status,
  patch: f.patch,
}));

const verdict = evaluateMergeConditions({ pr, checkRuns, reviews, files, expectedHeadSha });
console.log(
  JSON.stringify(
    {
      pr: number,
      head: pr.headSha,
      base: pr.base,
      checks: checkRuns.length,
      files: files.length,
      ...verdict,
    },
    null,
    2,
  ),
);
if (!verdict.ok) process.exit(1);
if (dryRun) process.exit(0);

const merged = JSON.parse(
  execFileSync(
    "gh",
    [
      "api",
      "-X",
      "PUT",
      `${repo}/pulls/${number}/merge`,
      "-f",
      "merge_method=merge",
      "-f",
      `sha=${pr.headSha}`,
      "-f",
      `commit_title=Merge PR #${number}: ${raw.title}`,
    ],
    { encoding: "utf8" },
  ),
);
console.log(JSON.stringify({ merged: merged.merged, mergeCommit: merged.sha }));
