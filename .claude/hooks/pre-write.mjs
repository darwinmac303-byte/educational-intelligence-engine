#!/usr/bin/env node
/**
 * PreToolUse(Edit|Write|MultiEdit|NotebookEdit): blocks secrets in content,
 * forbidden paths, hand edits of generated files, and edits of migrations
 * that are already on main.
 */
import { findSecrets } from "../../scripts/guardrails/secrets.mjs";
import { checkWritePath, guardrailSelfEdit } from "../../scripts/guardrails/files.mjs";
import { existsOnRef, mainRef } from "../../scripts/guardrails/git.mjs";
import { decide, readInput, relativeTo, rootForFile } from "./lib.mjs";

const input = readInput();
const t = input.tool_input ?? {};
const file = t.file_path ?? t.notebook_path;
if (!file) process.exit(0);

const root = rootForFile(String(file), input);
const rel = relativeTo(root, String(file));
const ref = mainRef(root);
const pathProblem = checkWritePath(rel, { existsOnMain: (p) => existsOnRef(ref, p, root) });
if (pathProblem) decide("deny", pathProblem);
const selfEdit = guardrailSelfEdit(rel);

const text = [
  t.content,
  t.new_string,
  t.new_source,
  ...(Array.isArray(t.edits) ? t.edits.map((e) => e?.new_string) : []),
]
  .filter((s) => typeof s === "string")
  .join("\n");
const secrets = findSecrets(text);
if (secrets.length > 0) {
  const what = [...new Set(secrets.map((s) => s.rule))].join(", ");
  decide(
    "deny",
    `The new content for ${rel} looks like it contains a secret (${what}). Secrets never go in the repository (CLAUDE.md §5.8); read them from the environment. If this is a deliberate test fixture, build the string at runtime or mark the line with "secret-scan: allow".`,
  );
}
if (selfEdit) decide("ask", selfEdit);
