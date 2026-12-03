#!/usr/bin/env node
/**
 * Regression and release-readiness gate. Runs every check this machine can
 * run, in CI order, and writes a report that states exactly what passed,
 * what failed (with the failing output verbatim) and what was SKIPPED and why.
 * A skipped check is never reported as passing (CLAUDE.md §5.1).
 *
 *   node scripts/dev/release-check.mjs [quick|full] [--report <file.md>]
 *
 * quick: guardrails, data validation, typecheck, lint, format, unit tests.
 * full:  quick + build, eval harness (Python 3.12), and, when the local
 *        Supabase stack is running: db lint, pgTAP, seeds, types, integration,
 *        engine evaluation and E2E.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const mode = args.includes("full") ? "full" : "quick";
const reportIdx = args.indexOf("--report");
const reportPath =
  reportIdx >= 0
    ? args[reportIdx + 1]
    : `reports/release-check-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.md`;

const sh = (cmd) =>
  spawnSync("bash", ["-c", cmd], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const supabaseUp = () =>
  sh("npx --no-install supabase status -o env 2>/dev/null | grep -q '^API_URL=\"http://127.0.0.1'")
    .status === 0;
const python312 = () =>
  ["python3.12", "eval/.venv/bin/python"].find(
    (p) => sh(`${p} --version 2>&1 | grep -q 'Python 3.12'`).status === 0,
  );

/** @type {{ name: string, cmd: string, needs?: () => string | null }[]} */
const steps = [
  { name: "Guardrails (secrets, doc duties)", cmd: "node scripts/guardrails/check-pr.mjs" },
  { name: "Guardrail and hook tests", cmd: "node --test scripts/guardrails/*.test.mjs" },
  { name: "Claude Code config", cmd: "node scripts/guardrails/check-claude-config.mjs" },
  { name: "Data validation", cmd: "npm run --silent data:validate" },
  {
    name: "Question seed matches fixtures",
    cmd: "npm run --silent questions:seed && git diff --exit-code -- supabase/seed/questions.sql",
  },
  {
    name: "Knowledge seed matches files",
    cmd: "node scripts/build-knowledge-seed.ts --check",
  },
  { name: "Typecheck", cmd: "npm run --silent typecheck" },
  { name: "Lint", cmd: "npm run --silent lint" },
  { name: "Format", cmd: "npm run --silent format:check" },
  { name: "Unit tests", cmd: "npm test --silent" },
];
const dbNeeds = () =>
  supabaseUp() ? null : "local Supabase stack is not running (`npm run db:start`, needs Docker)";
if (mode === "full") {
  steps.push(
    { name: "Build", cmd: "npm run --silent build" },
    {
      name: "Eval harness (ruff, mypy, pytest ≥90 % coverage)",
      get cmd() {
        const found = python312() ?? "python3.12";
        const py = found.includes("/") ? path.resolve(found) : found;
        return `cd eval && ${py} -m ruff check . && ${py} -m ruff format --check . && ${py} -m mypy && ${py} -m pytest -q --cov=eie_eval`;
      },
      needs: () =>
        python312() ? null : "Python 3.12 not found (run `bash scripts/dev/eval-env.sh`)",
    },
    {
      name: "DB lint",
      cmd: "npx supabase db lint --level warning --fail-on warning",
      needs: dbNeeds,
    },
    { name: "RLS and schema tests (pgTAP)", cmd: "npx supabase test db", needs: dbNeeds },
    {
      name: "Generated types up to date",
      cmd: "npm run --silent db:types && git diff --exit-code -- src/lib/database.types.ts",
      needs: dbNeeds,
    },
    { name: "Integration tests", cmd: "npm run --silent test:integration", needs: dbNeeds },
    {
      name: "Engine evaluation vs committed baseline",
      cmd: "node scripts/evaluate-engine.ts > reports/engine-eval.json && node scripts/dev/eval-compare.mjs eval/engine/results/latest.json reports/engine-eval.json",
      needs: dbNeeds,
    },
    {
      name: "E2E (Playwright)",
      cmd: "npm run --silent test:e2e",
      needs: () =>
        dbNeeds() ?? (sh("test -f .env.local").status === 0 ? null : ".env.local missing"),
    },
  );
}

mkdirSync(path.dirname(reportPath), { recursive: true });
mkdirSync("reports", { recursive: true });
const results = [];
for (const s of steps) {
  const why = s.needs?.() ?? null;
  if (why) {
    results.push({ ...s, status: "SKIPPED", detail: why, ms: 0 });
    console.log(`SKIP  ${s.name}: ${why}`);
    continue;
  }
  const t0 = Date.now();
  const r = sh(s.cmd);
  const ms = Date.now() - t0;
  const status = r.status === 0 ? "PASS" : "FAIL";
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  results.push({
    ...s,
    status,
    ms,
    detail: status === "FAIL" ? output.split("\n").slice(-60).join("\n") : "",
  });
  console.log(`${status.padEnd(5)} ${s.name} (${(ms / 1000).toFixed(1)} s)`);
  if (status === "FAIL") console.log(output.split("\n").slice(-25).join("\n"));
}

const count = (st) => results.filter((r) => r.status === st).length;
const head = (cmd) => sh(cmd).stdout.trim();
const verdict =
  count("FAIL") > 0
    ? "NOT READY: failures"
    : count("SKIPPED") > 0
      ? "INCOMPLETE: some checks were not run"
      : "All checks in this mode passed";
const md = [
  `# Release check (${mode})`,
  "",
  `- Commit: \`${head("git rev-parse --short HEAD")}\` on \`${head("git branch --show-current") || "detached"}\`${head("git status --porcelain") ? " (uncommitted changes present)" : ""}`,
  `- Run at: ${new Date().toISOString()}`,
  `- Node ${head("node --version")}; ${head("python3.12 --version 2>&1 || true")}; ${head("uname -sr")}`,
  `- Result: **${verdict}** (${count("PASS")} passed, ${count("FAIL")} failed, ${count("SKIPPED")} skipped)`,
  "",
  "Passing checks show the code passes the tests that exist; they are not a claim of",
  "accuracy or production readiness (CLAUDE.md §5.1).",
  "",
  "| Check | Status | Time |",
  "|---|---|---|",
  ...results.map(
    (r) =>
      `| ${r.name} | ${r.status} | ${r.status === "SKIPPED" ? "–" : `${(r.ms / 1000).toFixed(1)} s`} |`,
  ),
  "",
  ...results
    .filter((r) => r.status !== "PASS")
    .flatMap((r) => [
      `## ${r.status}: ${r.name}`,
      "",
      `Command: \`${r.cmd}\``,
      "",
      "```text",
      r.detail,
      "```",
      "",
    ]),
].join("\n");
writeFileSync(reportPath, md);
console.log(`\n${verdict}. Report: ${reportPath}`);
process.exit(count("FAIL") > 0 ? 1 : 0);
