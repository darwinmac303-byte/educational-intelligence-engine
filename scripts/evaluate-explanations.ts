/**
 * EIE-05 evaluation (P1-M5): for every graph the pipeline solves and EIE-04
 * verifies, compose an explanation and check its faithfulness; then plant
 * known unfaithfulness (src/server/engine/explain/mutate.ts) and measure how
 * much the checker catches.
 *
 *   node scripts/evaluate-explanations.ts [set.yaml ...]
 *        (default: eval/engine/solver-dev-v1.yaml eval/engine/verifier-dev-v1.yaml)
 *
 * Development sets only: blind or held-out sets are refused (EIE-05 is not
 * measured on them, and they must not be read for tuning).
 */
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { composeExplanation, COMPOSER_VERSION } from "../src/server/engine/explain/compose.ts";
import {
  checkFaithfulness,
  FAITHFULNESS_VERSION,
} from "../src/server/engine/explain/faithfulness.ts";
import { EXPLANATION_MUTATIONS, explanationMutants } from "../src/server/engine/explain/mutate.ts";
import { solveQuestion, SOLVER_VERSION } from "../src/server/engine/solver/solver.ts";
import { scoreItem, solverSetSchema } from "../src/server/engine/solver/score.ts";
import { understand } from "../src/server/engine/understand/understand.ts";
import { verifySolution, VERIFIER_VERSION } from "../src/server/engine/verifier/verify.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";

const paths = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const sets = paths.length
  ? paths
  : ["eval/engine/solver-dev-v1.yaml", "eval/engine/verifier-dev-v1.yaml"];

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
const names = {
  formulas: k.base.formulas.map((f) => f.name),
  constants: k.base.constants.map((c) => c.name),
  meanings: [...new Set(k.base.formulas.flatMap((f) => f.variables.map((v) => v.meaning)))],
};

let verified = 0;
let composed = 0;
let faithful = 0;
const refusals: Record<string, number> = {};
const unfaithful: unknown[] = [];
const byKind = Object.fromEntries(EXPLANATION_MUTATIONS.map((m) => [m, { n: 0, caught: 0 }]));
const escapes: unknown[] = [];

for (const path of sets) {
  const raw = readFileSync(path, "utf8");
  if (/blind|heldout/i.test(path) || /^blind:\s*true\b/m.test(raw)) {
    console.error(`${path}: blind or held-out set; EIE-05 is evaluated on development sets only`);
    process.exit(1);
  }
  const doc: unknown = parse(raw);
  if ((doc as { blind?: unknown }).blind === true) {
    console.error(`${path}: blind set; EIE-05 is evaluated on development sets only`);
    process.exit(1);
  }
  const set = solverSetSchema.parse(doc);
  for (const item of set.items) {
    const u = understand(item.stem);
    const out = solveQuestion({ stem: item.stem, quantities: u.quantities, target: u.target }, kb);
    if (out.status !== "solved" || scoreItem(item, out) !== "correct") continue;
    const v = verifySolution(
      { graph: out.graph, stem: item.stem, quantities: u.quantities, target: u.target },
      kb,
    );
    if (v.status !== "verified") continue;
    verified++;
    const c = composeExplanation(out.graph, v, kb);
    if (!c.ok) {
      refusals[c.reason] = (refusals[c.reason] ?? 0) + 1;
      continue;
    }
    composed++;
    const r = checkFaithfulness(c.explanation, out.graph, kb);
    if (r.faithful) faithful++;
    else
      unfaithful.push({
        id: `${set.set}/${item.id}`,
        problems: r.problems,
        steps: c.explanation.steps,
      });
    if (!r.faithful) continue;
    for (const m of explanationMutants(c.explanation, out.graph, names)) {
      const mr = checkFaithfulness(m.explanation, out.graph, kb);
      byKind[m.kind]!.n++;
      if (!mr.faithful) byKind[m.kind]!.caught++;
      else escapes.push({ id: `${set.set}/${item.id}`, kind: m.kind, note: m.note });
    }
  }
}

const rate = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 10000 : null);
const n = Object.values(byKind).reduce((s, c) => s + c.n, 0);
const caught = Object.values(byKind).reduce((s, c) => s + c.caught, 0);
console.log(
  JSON.stringify(
    {
      engine: {
        composer: COMPOSER_VERSION,
        faithfulness: FAITHFULNESS_VERSION,
        verifier: VERIFIER_VERSION,
        solver: SOLVER_VERSION,
        knowledge: k.version,
      },
      evidence:
        "development measurement on agent-written sets and planted unfaithfulness; faithfulness is not quality, and nothing here is human-rated",
      verifiedGraphs: verified,
      composed,
      refusals,
      faithful,
      faithfulnessRate: rate(faithful, composed),
      mutants: {
        n,
        caught,
        caughtRate: rate(caught, n),
        byKind: Object.fromEntries(
          Object.entries(byKind).map(([kind, c]) => [
            kind,
            { ...c, caughtRate: rate(c.caught, c.n) },
          ]),
        ),
      },
      unfaithful,
      escapes,
    },
    null,
    2,
  ),
);
