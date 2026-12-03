#!/usr/bin/env node
/**
 * Validates the Claude Code project configuration so a broken skill, agent
 * or hook is caught in CI rather than silently ignored at runtime:
 *  - .claude/settings.json parses and every hook script it runs exists;
 *  - each skill has frontmatter with a name equal to its folder and a
 *    description, stays under 500 lines, and its relative links resolve;
 *  - each agent has name/description, known tools, a valid model, and
 *    preloads only skills that exist;
 *  - names are unique.
 * Node built-ins only. Frontmatter is the simple "key: value" subset we use.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const problems = [];

export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) fm[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return { fm, body: text.slice(m[0].length) };
}

const list = (v) =>
  (v ?? "")
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const KNOWN_TOOLS = new Set([
  "Read",
  "Grep",
  "Glob",
  "Bash",
  "Edit",
  "Write",
  "MultiEdit",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
  "TodoWrite",
  "Agent",
  "Task",
  "Skill",
  "BashOutput",
  "KillShell",
]);
const MODELS = new Set(["inherit", "sonnet", "opus", "haiku", "fable"]);

// settings.json and hooks
const settingsPath = path.join(root, ".claude/settings.json");
try {
  const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  for (const [event, groups] of Object.entries(settings.hooks ?? {}))
    for (const g of groups)
      for (const h of g.hooks ?? []) {
        const m = /\$CLAUDE_PROJECT_DIR\/([^"\s]+)/.exec(h.command ?? "");
        if (m && !existsSync(path.join(root, m[1])))
          problems.push(`settings.json ${event}: hook script ${m[1]} does not exist`);
      }
} catch (e) {
  problems.push(`.claude/settings.json: ${e.message}`);
}

// skills
const names = new Map();
const skillsDir = path.join(root, ".claude/skills");
const skills = new Set();
for (const dir of existsSync(skillsDir) ? readdirSync(skillsDir) : []) {
  const file = path.join(skillsDir, dir, "SKILL.md");
  if (!existsSync(file)) {
    problems.push(`.claude/skills/${dir}: missing SKILL.md`);
    continue;
  }
  const text = readFileSync(file, "utf8");
  const parsed = frontmatter(text);
  if (!parsed) {
    problems.push(`${dir}/SKILL.md: no frontmatter`);
    continue;
  }
  const { fm, body } = parsed;
  if (fm.name !== dir)
    problems.push(`${dir}/SKILL.md: name "${fm.name}" must equal the folder name`);
  if (!fm.description || fm.description.length < 40)
    problems.push(`${dir}/SKILL.md: description missing or too short to trigger reliably`);
  if ((fm.description ?? "").length > 1024)
    problems.push(`${dir}/SKILL.md: description over 1024 characters`);
  if (text.split("\n").length > 500)
    problems.push(`${dir}/SKILL.md: over 500 lines; move detail into supporting files`);
  for (const [, link] of body.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
    const target = path.resolve(path.dirname(file), link);
    if (!existsSync(target)) problems.push(`${dir}/SKILL.md: broken link ${link}`);
  }
  if (names.has(fm.name)) problems.push(`duplicate name ${fm.name}`);
  names.set(fm.name, file);
  skills.add(fm.name);
}

// agents
const agentsDir = path.join(root, ".claude/agents");
for (const f of existsSync(agentsDir)
  ? readdirSync(agentsDir).filter((x) => x.endsWith(".md"))
  : []) {
  const parsed = frontmatter(readFileSync(path.join(agentsDir, f), "utf8"));
  if (!parsed) {
    problems.push(`agents/${f}: no frontmatter`);
    continue;
  }
  const { fm, body } = parsed;
  if (fm.name !== f.replace(/\.md$/, ""))
    problems.push(`agents/${f}: name "${fm.name}" must equal the file name`);
  if (!fm.description || fm.description.length < 40)
    problems.push(`agents/${f}: description missing or too short`);
  for (const t of list(fm.tools))
    if (!KNOWN_TOOLS.has(t) && !t.startsWith("mcp__"))
      problems.push(`agents/${f}: unknown tool ${t}`);
  if (fm.model && !MODELS.has(fm.model) && !fm.model.startsWith("claude-"))
    problems.push(`agents/${f}: unknown model ${fm.model}`);
  for (const s of list(fm.skills))
    if (!skills.has(s)) problems.push(`agents/${f}: preloads unknown skill ${s}`);
  if (body.trim().length < 200)
    problems.push(`agents/${f}: system prompt is too thin to be useful`);
  if (names.has(fm.name)) problems.push(`duplicate name ${fm.name} (skill and agent)`);
  names.set(fm.name, f);
}

if (problems.length) {
  console.error(`Claude Code config problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `Claude Code config OK: ${skills.size} skills, ${names.size - skills.size} agents, settings and hooks valid.`,
);
