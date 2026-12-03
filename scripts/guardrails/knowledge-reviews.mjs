/**
 * Human review of Knowledge Layer entries must come from people (owner's
 * standing authorization: agent labels are never independent validation;
 * Claude-generated knowledge never certifies itself).
 *
 * Mechanical checks, not a security boundary (CLAUDE.md §10):
 *   - an agent-authored commit may not add review records under knowledge/,
 *     change the owner-controlled reviewer list, or add EIE-06 expert
 *     judgements under eval/engine/rankings/;
 *   - a PR that adds review records or changes the reviewer list is never
 *     self-merged by an agent (scripts/dev/merge-pr.mjs): the owner merges it.
 */

export const REVIEWERS_FILE = "knowledge/reviewers.yaml";
/** Trailers Claude Code puts on its commits. */
const AGENT_TRAILER = /^(Co-Authored-By: Claude\b|Claude-Session:)/im;
/**
 * A YAML line that belongs to a review record: a `reviewer`, `contentHash`
 * or `reviews` key in any quoting or flow style. Keys are matched, not
 * values, so block scalars and values on the next line are caught too.
 */
const REVIEW_LINE = /(^|[\s{,\-])["']?(reviewer|contentHash|reviews)["']?\s*:/;

/** Added lines of a unified diff (without the leading "+", excluding the "+++" header). */
export function addedLines(patch) {
  if (patch === undefined || patch === null) return null;
  return patch
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1));
}

/** EIE-06 expert-ranking sets: their judgements are human review too (P1-M6). */
export const RANKINGS_DIR = "eval/engine/rankings/";
/** A YAML line that records a judgement: a `judge` or `judgements` key. */
const JUDGEMENT_LINE = /(^|[\s{,\-])["']?(judge|judgements)["']?\s*:/;

/** True if a change to this file records a human review or alters who may review. */
export function touchesHumanReview(path, added, status = "modified") {
  // Expert judgements may only come from people, whatever the file looks like.
  if (path.startsWith(RANKINGS_DIR))
    return added === null || added.some((l) => JUDGEMENT_LINE.test(l));
  // No diff text (GitHub omits it for large files): assume the worst.
  if (added === null) return path === REVIEWERS_FILE || path.startsWith("knowledge/");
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
