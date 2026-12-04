/**
 * EIE-06 evaluation (P1-M6).
 *
 *   node scripts/evaluate-complexity.ts [set.yaml ...]
 *        Profile every item the pipeline solves in the development sets
 *        (default: eval/engine/solver-dev-v1.yaml eval/engine/verifier-dev-v1.yaml)
 *        and report the feature distribution. Descriptive only: no gate claim.
 *
 *   node scripts/evaluate-complexity.ts --rankings <ranking-set.yaml>
 *        Compare the profile with an expert order from human pairwise
 *        judgements (docs/phase1/EIE-06_RANKING_DESIGN.md). Every judge must
 *        be appointed in knowledge/reviewers.yaml; agent judgements are refused.
 *
 * Blind and held-out sets are refused in both modes.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import { COMPLEXITY_VERSION, complexityProfile } from "../src/server/engine/complexity/profile.ts";
import {
  evaluateRanking,
  isSeededPlan,
  RANKING_VERSION,
  rankingSetSchema,
} from "../src/server/engine/complexity/ranking.ts";
import { SOLVER_VERSION, solveQuestion } from "../src/server/engine/solver/solver.ts";
import { solverSetSchema } from "../src/server/engine/solver/score.ts";
import { understand } from "../src/server/engine/understand/understand.ts";
import { reviewersFileSchema } from "../src/server/knowledge/schema.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";

const RANKINGS_DIR = "eval/engine/rankings/";

const args = process.argv.slice(2);
const rankingsAt = args.indexOf("--rankings");
const rankingsPath = rankingsAt >= 0 ? args[rankingsAt + 1] : undefined;
const paths = args.filter(
  (a, i) => !a.startsWith("--") && !(rankingsAt >= 0 && i === rankingsAt + 1),
);

const k = loadKnowledge();
if (!k.ok) {
  console.error(k.problems.join("\n"));
  process.exit(1);
}
const kb = {
  version: k.version,
  formulas: k.base.formulas,
  constants: k.base.constants,
  misconceptions: k.base.misconceptions,
};

function refuseProtected(path: string, raw: string) {
  if (/blind|heldout/i.test(path) || /^blind:\s*true\b/m.test(raw)) {
    console.error(`${path}: blind or held-out set; EIE-06 does not read them`);
    process.exit(1);
  }
}

function profileStem(stem: string) {
  const u = understand(stem);
  const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
  if (out.status !== "solved") return { ok: false as const, reason: `not solved (${out.status})` };
  return complexityProfile({ graph: out.graph, quantities: u.quantities }, kb);
}

if (rankingsPath) {
  // Expert judgements are read only where the PR guardrail protects them, only as
  // committed at HEAD (never the working tree, which skip-worktree could hide), and only
  // from files no agent commit has touched (CLAUDE.md: agent labels are never independent
  // validation). The agent check reads commit trailers: a convention, not a security
  // boundary (CLAUDE.md §10).
  const rel = relative(process.cwd(), resolve(rankingsPath)).split(sep).join("/");
  if (!rel.startsWith(RANKINGS_DIR) || rel.includes("..")) {
    console.error(`ranking sets are read only from ${RANKINGS_DIR}`);
    process.exit(1);
  }
  const git = (a: string[]) => execFileSync("git", a, { encoding: "utf8" });
  if (git(["status", "--porcelain", "--", rel]).trim()) {
    console.error(`${rel}: has uncommitted changes; only a committed ranking set is measured`);
    process.exit(1);
  }
  const messages = git(["log", "--format=%B%x00", "--", rel]);
  if (!messages.trim()) {
    console.error(`${rel}: is not committed`);
    process.exit(1);
  }
  if (/^(Co-Authored-By: Claude\b|Claude-Session:)/im.test(messages)) {
    console.error(`${rel}: an agent commit touched this ranking set; it cannot be measured`);
    process.exit(1);
  }
  const entry = git(["ls-tree", "HEAD", "--", rel]).trim();
  if (!/^100644 blob /.test(entry)) {
    console.error(`${rel}: must be a regular committed file (not a symlink or directory)`);
    process.exit(1);
  }
  const raw = git(["show", `HEAD:${rel}`]);
  refuseProtected(rankingsPath, raw);
  const set = rankingSetSchema.parse(parse(raw));
  // The plan is frozen, in two commits that the owner reviews (design: "Planned pairs"):
  //  1. the file's first commit holds the items only: no pairSeed, pairs or judgements;
  //  2. a later commit adds pairSeed and pairs with judgements still empty.
  // The items never change after commit 1, and the seed and pairs never change after
  // commit 2. So stems are fixed before anyone knows the seed, and neither pairs nor items
  // can be chosen or dropped once judging has started.
  const history = git(["log", "--reverse", "--format=%H", "--", rel])
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const itemsOf = (v: unknown) =>
    Array.isArray(v)
      ? v.map((i: { id?: unknown; stem?: unknown } | null) => ({ id: i?.id, stem: i?.stem }))
      : v;
  let seedCommit: string | undefined;
  const planProblem = (() => {
    let seeded = false;
    seedCommit = undefined;
    for (const [n, c] of history.entries()) {
      let doc: Record<string, unknown>;
      try {
        doc = (parse(git(["show", `${c}:${rel}`])) ?? {}) as Record<string, unknown>;
      } catch {
        return `commit ${c.slice(0, 7)} does not parse`;
      }
      const judged = Array.isArray(doc.judgements) && doc.judgements.length > 0;
      if (!same(itemsOf(doc.items), itemsOf(set.items)))
        return `the items differ at ${c.slice(0, 7)} from HEAD`;
      const hasPlan = doc.pairSeed !== undefined || doc.pairs !== undefined;
      if (n === 0 && (hasPlan || judged))
        return "the first commit must hold the items only (no pairSeed, pairs or judgements)";
      if (!seeded && hasPlan) {
        seeded = true;
        seedCommit = c;
        if (judged) return `the commit that adds pairSeed (${c.slice(0, 7)}) also adds judgements`;
      }
      if (!seeded && judged) return `judgements before the plan, at ${c.slice(0, 7)}`;
      if (seeded && (doc.pairSeed !== set.pairSeed || !same(doc.pairs, set.pairs)))
        return `pairSeed or pairs changed at ${c.slice(0, 7)}`;
    }
    return undefined;
  })();
  if (planProblem) {
    console.error(`${rel}: ${planProblem}; the plan must be frozen as the design describes`);
    process.exit(1);
  }
  if (!seedCommit) {
    console.error(`${rel}: no commit adds pairSeed and pairs`);
    process.exit(1);
  }
  // The profile is frozen with the plan, before any judgement is visible: the engine, the
  // Knowledge Layer and this script must be the same as at the plan commit. Otherwise a
  // profile tuned on committed judgements would be scored against them. Measure on a
  // checkout whose code matches the plan commit; a set whose engine has moved on is spent
  // for this engine (design: "Keeping the measurement honest").
  // reviewers.yaml is excluded: reviewers are appointed after the plan, and it is read from HEAD.
  const FROZEN = [
    "src/server/engine",
    "src/server/knowledge",
    "src/server/content",
    "knowledge",
    ":!knowledge/reviewers.yaml",
    "content/registry",
    "scripts/evaluate-complexity.ts",
  ];
  try {
    execFileSync("git", ["diff", "--quiet", seedCommit, "HEAD", "--", ...FROZEN]);
  } catch {
    console.error(
      `${rel}: the engine, Knowledge Layer or this script changed after the plan commit ` +
        `${seedCommit.slice(0, 7)}; the profile must be frozen before judging, so measure on a ` +
        "checkout that matches the plan commit, or the set is spent for this engine",
    );
    process.exit(1);
  }
  // The pairs themselves are not a choice: they must be exactly planPairs(items, pairSeed),
  // so nobody can plan pairs with large profile-score gaps. The owner chooses pairSeed.
  if (!isSeededPlan(set)) {
    console.error(
      `${rel}: pairs must be exactly planPairs(items, pairSeed) (src/server/engine/complexity/ranking.ts); ` +
        "hand-chosen pairs are refused",
    );
    process.exit(1);
  }
  // Everything the measurement depends on comes from HEAD, with no local changes: the
  // reviewer list, the engine, the scripts and the Knowledge Layer. skip-worktree and
  // assume-unchanged flags are refused, since they hide local edits from git status.
  const hidden = git(["ls-files", "-v", "--", "src", "scripts", "knowledge", RANKINGS_DIR])
    .split("\n")
    .filter((l) => /^[Sh] |^[a-z] /.test(l));
  if (hidden.length) {
    console.error(`files flagged skip-worktree or assume-unchanged: ${hidden.join(", ")}`);
    process.exit(1);
  }
  try {
    execFileSync("git", ["diff", "HEAD", "--quiet", "--", "src", "scripts", "knowledge"]);
  } catch {
    console.error("the engine, scripts or Knowledge Layer have uncommitted changes");
    process.exit(1);
  }
  const head = git(["rev-parse", "HEAD"]).trim();
  const appointed = new Set(
    reviewersFileSchema.parse(parse(git(["show", "HEAD:knowledge/reviewers.yaml"]))).reviewers,
  );
  const unappointed = [
    ...new Set(set.judgements.map((j) => j.judge).filter((j) => !appointed.has(j))),
  ];
  if (unappointed.length) {
    console.error(
      `judges not appointed in knowledge/reviewers.yaml: ${unappointed.join(", ")}; ` +
        "only appointed people's judgements form the expert order",
    );
    process.exit(1);
  }
  const scores = new Map<string, number>();
  const unprofiled: { id: string; reason: string }[] = [];
  for (const item of set.items) {
    const p = profileStem(item.stem);
    if (p.ok) scores.set(item.id, p.complexity.score);
    else unprofiled.push({ id: item.id, reason: p.reason });
  }
  console.log(
    JSON.stringify(
      {
        engine: {
          complexity: COMPLEXITY_VERSION,
          ranking: RANKING_VERSION,
          solver: SOLVER_VERSION,
          knowledge: k.version,
        },
        commit: head,
        set: set.set,
        track: set.track,
        unprofiled,
        result: evaluateRanking(set, scores),
      },
      null,
      2,
    ),
  );
} else {
  const sets = paths.length
    ? paths
    : ["eval/engine/solver-dev-v1.yaml", "eval/engine/verifier-dev-v1.yaml"];
  const rows: { id: string; complexity: unknown; reasons: readonly string[] }[] = [];
  const refusals: Record<string, number> = {};
  for (const path of sets) {
    const raw = readFileSync(path, "utf8");
    refuseProtected(path, raw);
    const set = solverSetSchema.parse(parse(raw));
    for (const item of set.items) {
      const p = profileStem(item.stem);
      if (!p.ok) {
        refusals[p.reason] = (refusals[p.reason] ?? 0) + 1;
        continue;
      }
      rows.push({ id: `${set.set}/${item.id}`, complexity: p.complexity, reasons: p.reasons });
    }
  }
  const feats = [
    "steps",
    "formulaCount",
    "distinctConcepts",
    "algebraicDepth",
    "unitConversions",
    "score",
  ] as const;
  const dist = Object.fromEntries(
    feats.map((f) => {
      const xs = rows
        .map((r) => (r.complexity as Record<string, number>)[f]!)
        .sort((a, b) => a - b);
      return [
        f,
        {
          min: xs[0] ?? null,
          median: xs[Math.floor(xs.length / 2)] ?? null,
          max: xs.at(-1) ?? null,
        },
      ];
    }),
  );
  console.log(
    JSON.stringify(
      {
        engine: { complexity: COMPLEXITY_VERSION, solver: SOLVER_VERSION, knowledge: k.version },
        evidence:
          "descriptive profile of agent-written development items; no expert order exists yet, so nothing here measures EIE-06 against its gate",
        profiled: rows.length,
        refusals,
        distribution: dist,
        items: rows,
      },
      null,
      2,
    ),
  );
}
