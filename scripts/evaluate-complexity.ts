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
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { COMPLEXITY_VERSION, complexityProfile } from "../src/server/engine/complexity/profile.ts";
import {
  evaluateRanking,
  RANKING_VERSION,
  rankingSetSchema,
} from "../src/server/engine/complexity/ranking.ts";
import { SOLVER_VERSION, solveQuestion } from "../src/server/engine/solver/solver.ts";
import { solverSetSchema } from "../src/server/engine/solver/score.ts";
import { understand } from "../src/server/engine/understand/understand.ts";
import { reviewersFileSchema } from "../src/server/knowledge/schema.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";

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
  const raw = readFileSync(rankingsPath, "utf8");
  refuseProtected(rankingsPath, raw);
  const set = rankingSetSchema.parse(parse(raw));
  const appointed = new Set(
    reviewersFileSchema.parse(parse(readFileSync("knowledge/reviewers.yaml", "utf8"))).reviewers,
  );
  const unappointed = [
    ...new Set(
      set.judgements.map((j) => j.judge).filter((j) => j !== "owner" && !appointed.has(j)),
    ),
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
        },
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
