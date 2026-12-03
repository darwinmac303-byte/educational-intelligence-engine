#!/usr/bin/env node
/**
 * Compares two engine-evaluation results (scripts/evaluate-engine.ts output)
 * and reports regressions, so a change cannot quietly lower verifier,
 * reference-solution, classifier or weakness-detection quality.
 *
 *   node scripts/dev/eval-compare.mjs <baseline.json> <candidate.json> [--markdown] [--no-fail]
 *
 * Direction comes from the metric name. Metrics in a group whose sample size
 * changed are reported as "not comparable" instead of guessed at. Timings
 * are machine-dependent and ignored. Exit 1 on any regression unless --no-fail.
 */
import { readFileSync } from "node:fs";

const HIGHER =
  /^(agree|rightVerified|verified|caught|top1|top3|classifiedCorrect|recall\w*|withSolution)$/;
const LOWER =
  /^(falseAccepts|offSyllabusConfident|otherErrors|falsePositiveRate|key_mismatch_missed)$/;
const SIZE = /^(n|total|rightTotal|fixtures|mutants|inputs|wrongProviderAnswers)$/;
const IGNORE = /^(generated_at|timings_ms_per_call|environment|maxMsPerInput|deepNestingMs)$/;
const RATE_TOLERANCE = 0.005; // simulated rates jitter slightly between runs

/** @returns {Map<string, { value: unknown, leaf: string, group: string }>} */
function flatten(obj, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (IGNORE.test(k)) continue;
    const p = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v))
      out.set(`${p}.length`, {
        value: v.length,
        leaf: k === "missed" ? "key_mismatch_missed" : `${k}.length`,
        group: prefix,
      });
    else if (v && typeof v === "object") flatten(v, p, out);
    else out.set(p, { value: v, leaf: k, group: prefix });
  }
  return out;
}

export function compare(base, cand) {
  const a = flatten(base);
  const b = flatten(cand);
  const sizeChanged = new Set();
  for (const [p, x] of a)
    if (SIZE.test(x.leaf) && b.has(p) && b.get(p).value !== x.value) sizeChanged.add(x.group);
  const rows = [];
  for (const [p, x] of a) {
    const y = b.get(p);
    if (!y) {
      rows.push({ metric: p, base: x.value, cand: "(missing)", verdict: "missing" });
      continue;
    }
    if (x.value === y.value) continue;
    const dir = HIGHER.test(x.leaf) ? 1 : LOWER.test(x.leaf) ? -1 : 0;
    let verdict = "changed";
    if (sizeChanged.has(x.group) && !SIZE.test(x.leaf))
      verdict = "not comparable (sample size changed)";
    else if (dir !== 0 && typeof x.value === "number" && typeof y.value === "number") {
      const delta = (y.value - x.value) * dir;
      const isRate = !Number.isInteger(x.value) || !Number.isInteger(y.value);
      if (isRate && Math.abs(y.value - x.value) <= RATE_TOLERANCE) verdict = "within tolerance";
      else verdict = delta > 0 ? "improved" : "REGRESSED";
    }
    rows.push({ metric: p, base: x.value, cand: y.value, verdict });
  }
  for (const [p, y] of b)
    if (!a.has(p)) rows.push({ metric: p, base: "(new)", cand: y.value, verdict: "new" });
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [basePath, candPath] = process.argv.slice(2).filter((x) => !x.startsWith("--"));
  if (!basePath || !candPath) {
    console.error(
      "usage: eval-compare.mjs <baseline.json> <candidate.json> [--markdown] [--no-fail]",
    );
    process.exit(2);
  }
  const rows = compare(
    JSON.parse(readFileSync(basePath, "utf8")),
    JSON.parse(readFileSync(candPath, "utf8")),
  );
  const regressions = rows.filter((r) => r.verdict === "REGRESSED" || r.verdict === "missing");
  const fmt = (v) => (typeof v === "number" && !Number.isInteger(v) ? v.toFixed(4) : String(v));
  if (process.argv.includes("--markdown")) {
    console.log(`| Metric | Baseline | Candidate | Verdict |\n|---|---|---|---|`);
    for (const r of rows)
      console.log(`| ${r.metric} | ${fmt(r.base)} | ${fmt(r.cand)} | ${r.verdict} |`);
  } else {
    for (const r of rows)
      console.log(`${r.verdict.padEnd(12)} ${r.metric}: ${fmt(r.base)} -> ${fmt(r.cand)}`);
  }
  console.log(
    rows.length === 0
      ? "No metric changed."
      : `${rows.length} change(s), ${regressions.length} regression(s).`,
  );
  if (regressions.length && !process.argv.includes("--no-fail")) process.exit(1);
}
