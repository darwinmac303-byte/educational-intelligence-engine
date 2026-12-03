/**
 * File-write guardrails (PreToolUse hook on Edit/Write) and the doc-duty
 * check shared by the Stop hook and CI. Node built-ins only.
 */
import { forbiddenPath } from "./secrets.mjs";

/** Files produced by a script: edit the source and re-run the script instead. */
export const GENERATED = {
  "supabase/seed/questions.sql":
    "edit supabase/seed/fixtures/questions.yaml, then `npm run questions:seed`",
  "supabase/seed/curriculum.sql":
    "edit the syllabus maps in eval/syllabus/, then `npm run curriculum:seed`",
  "src/lib/database.types.ts": "add a migration, then `npm run db:types` against the local stack",
  "package-lock.json": "change dependencies with npm (and record why in docs/DECISIONS.md)",
};

/** The guardrails themselves: changing them needs the person's confirmation. */
export function guardrailSelfEdit(relPath) {
  if (
    relPath === ".claude/settings.json" ||
    relPath.startsWith(".claude/hooks/") ||
    relPath.startsWith("scripts/guardrails/") ||
    relPath === ".github/workflows/guardrails.yml"
  )
    return `${relPath} is part of the guardrails; changing it needs the owner's confirmation (docs/CLAUDE_CODE.md).`;
  return null;
}

export const MIGRATION_NAME = /^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql$/;

/**
 * @param {string} relPath repository-relative, forward slashes
 * @param {{ existsOnMain: (p: string) => boolean }} ctx
 * @returns {string | null} reason to block, or null
 */
export function checkWritePath(relPath, ctx) {
  if (relPath.startsWith("../") || relPath.startsWith("/")) return null; // outside the repo
  const forbidden = forbiddenPath(relPath);
  if (forbidden) return `Writing ${relPath} is blocked: ${forbidden}.`;
  const generated = GENERATED[relPath];
  if (generated) return `${relPath} is generated; do not edit it by hand: ${generated}.`;
  if (relPath.startsWith("supabase/migrations/")) {
    if (!MIGRATION_NAME.test(relPath))
      return `Migration files are named supabase/migrations/YYYYMMDDHHMMSS_snake_case.sql (got ${relPath}).`;
    if (ctx.existsOnMain(relPath))
      return `${relPath} is already on main, so it may have been applied. Never edit an applied migration; add a new one (CLAUDE.md §5.9).`;
  }
  return null;
}

/**
 * Doc duties from CLAUDE.md §9 that can be checked mechanically.
 *
 * @param {string[]} changed repository-relative paths changed by the work
 * @param {{ dependenciesChanged?: boolean }} [extra]
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function docDuties(changed, extra = {}) {
  const has = (p) => changed.some((f) => f === p);
  const any = (re) => changed.some((f) => re.test(f));
  const errors = [];
  const warnings = [];

  if (any(/^supabase\/migrations\/.+\.sql$/)) {
    if (!has("docs/DATABASE_SCHEMA.md"))
      errors.push("A migration changed but docs/DATABASE_SCHEMA.md did not (CLAUDE.md §9).");
    if (!any(/^supabase\/tests\/.+\.sql$/))
      errors.push(
        "A migration changed but no pgTAP test in supabase/tests/ did (CLAUDE.md §8: RLS tests for every migration).",
      );
  }
  if (extra.dependenciesChanged && !has("docs/DECISIONS.md"))
    errors.push(
      "Dependencies changed but docs/DECISIONS.md did not; every dependency needs a recorded reason (CLAUDE.md §3).",
    );
  if (any(/^\.github\/workflows\//) && !has("docs/TESTING.md"))
    warnings.push("CI workflows changed; check whether docs/TESTING.md needs the change.");
  if (any(/^src\/server\/(engine|ai|tutor)\//) && !has("docs/AI_ARCHITECTURE.md"))
    warnings.push(
      "Engine code changed; update docs/AI_ARCHITECTURE.md if behaviour, verification or evaluation changed.",
    );
  if (any(/^src\/server\/(auth|supabase)\/|^src\/proxy\.ts$/) && !has("docs/SECURITY.md"))
    warnings.push(
      "Auth/session code changed; update docs/SECURITY.md if auth, RLS or data handling changed.",
    );
  const substantive = changed.filter((f) => !f.startsWith("docs/") && !f.endsWith(".md"));
  if (substantive.length > 0 && !has("docs/PROGRESS.md"))
    warnings.push(
      "docs/PROGRESS.md is updated in every PR that completes or starts work (CLAUDE.md §9).",
    );
  return { errors, warnings };
}

/**
 * @param {string | null} before package.json text at the base, or null
 * @param {string | null} after package.json text now, or null
 */
export function dependenciesChanged(before, after) {
  const deps = (t) => {
    if (!t) return "";
    try {
      const j = JSON.parse(t);
      return JSON.stringify([
        j.dependencies ?? {},
        j.devDependencies ?? {},
        j.optionalDependencies ?? {},
      ]);
    } catch {
      return t;
    }
  };
  return deps(before) !== deps(after);
}
