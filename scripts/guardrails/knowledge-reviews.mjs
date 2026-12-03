/**
 * Human review of Knowledge Layer entries must come from people (owner's
 * standing authorization: agent labels are never independent validation;
 * Claude-generated knowledge never certifies itself).
 *
 * Mechanical checks, not a security boundary (CLAUDE.md §10):
 *   - an agent-authored commit may not add review records under knowledge/
 *     or change the owner-controlled reviewer list;
 *   - a PR that adds review records or changes the reviewer list is never
 *     self-merged by an agent (scripts/dev/merge-pr.mjs): the owner merges it.
 */

export const REVIEWERS_FILE = "knowledge/reviewers.yaml";
/** Trailers Claude Code puts on its commits. */
const AGENT_TRAILER = /^(Co-Authored-By: Claude\b|Claude-Session:)/im;
/** A YAML line that records a review: `reviewer: owner` or `reviewer: reviewer:<id>`. */
const REVIEW_LINE = /\breviewer:\s*["']?(owner\b|reviewer:)/;

/** Added lines of a unified diff (without the leading "+", excluding the "+++" header). */
export function addedLines(patch) {
  return (patch ?? "")
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1));
}

/** True if a change to this file records a human review or alters who may review. */
export function touchesHumanReview(path, added, status = "modified") {
  if (path === REVIEWERS_FILE) return status !== "added" || added.some((l) => /^\s*-\s*\S/.test(l));
  return path.startsWith("knowledge/") && added.some((l) => REVIEW_LINE.test(l));
}

/**
 * @param {{ sha: string, message: string, changes: { path: string, added: string[], status?: string }[] }[]} commits
 * @returns {string[]} errors
 */
export function agentReviewViolations(commits) {
  const errors = [];
  for (const c of commits) {
    if (!AGENT_TRAILER.test(c.message)) continue;
    for (const ch of c.changes)
      if (touchesHumanReview(ch.path, ch.added, ch.status))
        errors.push(
          `${c.sha.slice(0, 8)} ${ch.path}: an agent commit adds human review records or changes the reviewer list; only the owner or appointed reviewers do that.`,
        );
  }
  return errors;
}
