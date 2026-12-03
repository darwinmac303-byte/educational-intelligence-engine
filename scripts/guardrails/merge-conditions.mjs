/**
 * The machine-checkable part of the owner's standing merge authorization
 * (2026-12-03, docs/PHASE1_APPROVAL.md §0). Claude may merge a routine
 * internal PR only when all seven conditions hold; this checks the ones a
 * program can check. Scope (1), unresolved high-severity issues (4, beyond
 * "changes requested") and human educational or legal review (7, beyond the
 * `needs-owner` / `needs-human-review` labels) remain Claude's judgement and
 * are recorded in the PR before merging.
 *
 * Pure function: no network. scripts/dev/merge-pr.mjs fetches the data.
 */

/** Paths that must never reach main through a self-merge (condition 5). */
const FORBIDDEN_PATHS = [
  { re: /(^|\/)\.env(\.(?!example$)[^/]*)?$/, why: "environment file (credentials)" },
  { re: /(^|\/)(id_rsa|id_ed25519)(\.pub)?$|\.pem$|\.p12$|\.key$/, why: "key material" },
  { re: /^eval\/store\//, why: "private benchmark store" },
  { re: /(^|\/)private-bench(mark)?\//, why: "private benchmark content" },
  { re: /(^|\/)student-data\//, why: "student data" },
];

import { addedLines, REVIEWERS_FILE, touchesHumanReview } from "./knowledge-reviews.mjs";

const BLOCKING_LABELS = new Set(["needs-owner", "needs-human-review", "do-not-merge"]);
const OK_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

/**
 * @param {{
 *   pr: { state: string, draft?: boolean, base: string, headSha: string,
 *         mergeable: boolean | null, mergeableState: string, labels: string[] },
 *   checkRuns: { id?: number, name: string, status: string, conclusion: string | null }[],
 *   reviews: { user: string, state: string }[],
 *   files: (string | { filename: string, status?: string, patch?: string })[],
 *   expectedHeadSha?: string,
 *   allowedBases?: string[],
 * }} input
 * @returns {{ ok: boolean, failures: string[] }}
 */
export function evaluateMergeConditions(input) {
  const { pr, reviews, files } = input;
  const allowedBases = input.allowedBases ?? ["main"];
  const failures = [];

  if (pr.state !== "open") failures.push(`PR is ${pr.state}, not open`);
  if (pr.draft) failures.push("PR is a draft");
  if (!allowedBases.includes(pr.base))
    failures.push(`base is ${pr.base}, not ${allowedBases.join("/")}`);
  const want = input.expectedHeadSha;
  if (want && (want.length < 7 || !pr.headSha.startsWith(want)))
    failures.push(`head moved: expected ${input.expectedHeadSha}, found ${pr.headSha}`);
  if (pr.mergeable !== true || pr.mergeableState !== "clean")
    failures.push(`not cleanly mergeable (mergeable=${pr.mergeable}, state=${pr.mergeableState})`);

  // Condition 2: every check on the exact head commit finished green. Only the
  // latest run of each check counts (a re-run or retarget supersedes older ones).
  const latestRuns = new Map();
  for (const c of input.checkRuns)
    if (!latestRuns.has(c.name) || (c.id ?? 0) > (latestRuns.get(c.name).id ?? 0))
      latestRuns.set(c.name, c);
  const checkRuns = [...latestRuns.values()];
  if (checkRuns.length === 0) failures.push("no CI check runs on the head commit");
  for (const c of checkRuns) {
    if (c.status !== "completed") failures.push(`check "${c.name}" is ${c.status}`);
    else if (!OK_CONCLUSIONS.has(c.conclusion ?? ""))
      failures.push(`check "${c.name}" concluded ${c.conclusion}`);
  }

  // Condition 4 (partly): no reviewer's latest review asks for changes.
  const latest = new Map();
  for (const r of reviews) if (r.state !== "COMMENTED") latest.set(r.user, r.state);
  for (const [user, state] of latest)
    if (state === "CHANGES_REQUESTED") failures.push(`${user} requested changes`);

  // Condition 7 (partly): a human-review label stops a self-merge.
  for (const l of pr.labels)
    if (BLOCKING_LABELS.has(l)) failures.push(`label "${l}" requires a human decision`);

  // Condition 5: nothing secret, private-benchmark or student data in the diff.
  for (const entry of files) {
    const f = typeof entry === "string" ? entry : entry.filename;
    for (const { re, why } of FORBIDDEN_PATHS) if (re.test(f)) failures.push(`${f}: ${why}`);
    // Condition 7: human review records and the reviewer list are the owner's to merge.
    if (typeof entry !== "string" && touchesHumanReview(f, addedLines(entry.patch), entry.status))
      failures.push(
        `${f}: records human review or changes the reviewer list; the owner merges this`,
      );
    if (typeof entry === "string" && f === REVIEWERS_FILE)
      failures.push(`${f}: reviewer list changed; the owner merges this`);
  }

  return { ok: failures.length === 0, failures };
}
