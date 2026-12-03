/**
 * EIE-04 evaluation (P1-M4): false alarms on correct solver graphs, catch
 * rate on the solver's own wrong graphs, and catch rate per error class on
 * mutants of correct graphs (src/server/engine/verifier/mutate.ts).
 *
 *   node scripts/evaluate-verifier.ts [set.yaml ...]
 *        (default: eval/engine/solver-dev-v1.yaml eval/engine/verifier-dev-v1.yaml)
 *
 * A blind or held-out set is refused unless --blind is given; then only
 * aggregates are printed (no items, no escapes). Run it once per frozen commit.
 *
 * Terms:
 *   false alarm  a correct graph (agrees with the set's key) refuted
 *   verify rate  share of correct graphs verified (the rest stay unverified)
 *   caught       a wrong graph or mutant NOT verified (refuted or unverified)
 *   refuted      a wrong graph or mutant refuted (a positive finding)
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { solveQuestion, SOLVER_VERSION } from "../src/server/engine/solver/solver.ts";
import { scoreItem, solverSetSchema } from "../src/server/engine/solver/score.ts";
import { understand, UNDERSTANDING_VERSION } from "../src/server/engine/understand/understand.ts";
import {
  MUTATION_KINDS,
  mutants,
  type MutationKind,
} from "../src/server/engine/verifier/mutate.ts";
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
const kb = { version: k.version, formulas: k.base.formulas, constants: k.base.constants };

type Counts = { n: number; verified: number; unverified: number; refuted: number };
const zero = (): Counts => ({ n: 0, verified: 0, unverified: 0, refuted: 0 });
const add = (c: Counts, s: "verified" | "unverified" | "refuted") => {
  c.n++;
  c[s]++;
};
const correct = zero();
const wrong = zero();
const mutantsOfVerified = Object.fromEntries(MUTATION_KINDS.map((m) => [m, zero()])) as Record<
  MutationKind,
  Counts
>;
const notes: unknown[] = [];
const escapes: unknown[] = [];
const hashes: Record<string, string> = {};

let blind = false;
for (const path of sets) {
  const raw = readFileSync(path, "utf8");
  if (
    process.env.EIE_BLIND_EVAL === "1" ||
    /blind|heldout/i.test(path) ||
    /^blind:\s*true\b/m.test(raw)
  ) {
    if (!process.argv.includes("--blind")) {
      console.error(`${path}: blind or held-out set; run once on a frozen commit with --blind`);
      process.exit(1);
    }
    blind = true;
  }
  hashes[path] = createHash("sha256").update(raw).digest("hex");
  // Mirrors evaluate-solver.ts: also blind when the parsed document says so,
  // and a file that mentions "blind" at all never prints parser detail.
  const quiet = blind || /blind/i.test(raw);
  let doc: unknown;
  try {
    doc = parse(raw, { prettyErrors: false });
  } catch (e) {
    console.error(quiet ? `${path}: not valid YAML` : String(e));
    process.exit(1);
  }
  const parsed = solverSetSchema.safeParse(doc);
  if (!parsed.success) {
    console.error(quiet ? `${path}: set does not validate` : JSON.stringify(parsed.error.issues));
    process.exit(1);
  }
  if ((doc as { blind?: unknown }).blind === true && !blind) {
    if (!process.argv.includes("--blind")) {
      console.error(`${path}: blind set; run once on a frozen commit with --blind`);
      process.exit(1);
    }
    blind = true;
  }
  const set = parsed.data;
  for (const item of set.items) {
    const u = understand(item.stem);
    const out = solveQuestion({ stem: item.stem, quantities: u.quantities, target: u.target }, kb);
    if (out.status !== "solved") continue;
    const outcome = scoreItem(item, out);
    const v = verifySolution(
      { graph: out.graph, stem: item.stem, quantities: u.quantities, target: u.target },
      kb,
    );
    if (outcome === "correct") {
      add(correct, v.status);
      if (v.status !== "verified")
        notes.push({
          id: `${set.set}/${item.id}`,
          status: v.status,
          checks: v.checks
            .filter((c) => c.outcome !== "pass")
            .map((c) => `${c.method}: ${c.outcome} (${c.detail})`),
        });
      if (v.status !== "verified") continue;
      for (const m of mutants(out.graph, u.quantities, kb)) {
        const mv = verifySolution(
          { graph: m.graph, stem: item.stem, quantities: u.quantities, target: u.target },
          kb,
        );
        add(mutantsOfVerified[m.kind], mv.status);
        if (mv.status === "verified")
          escapes.push({ id: `${set.set}/${item.id}`, kind: m.kind, mutation: m.note });
      }
    } else {
      add(wrong, v.status);
      notes.push({ id: `${set.set}/${item.id}`, outcome, status: v.status });
    }
  }
}

const rate = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 10000 : null);
const allMut = Object.values(mutantsOfVerified).reduce(
  (s, c) => ({
    n: s.n + c.n,
    verified: s.verified + c.verified,
    unverified: s.unverified + c.unverified,
    refuted: s.refuted + c.refuted,
  }),
  zero(),
);
const report = {
  sets: hashes,
  engine: {
    verifier: VERIFIER_VERSION,
    solver: SOLVER_VERSION,
    understanding: UNDERSTANDING_VERSION,
    knowledge: k.version,
  },
  evidence:
    "development measurement on agent-written sets and planted errors; not human-reviewed, not a release-gate result",
  correctGraphs: {
    ...correct,
    falseAlarmRate: rate(correct.refuted, correct.n),
    verifyRate: rate(correct.verified, correct.n),
  },
  wrongGraphs: { ...wrong, caughtRate: rate(wrong.n - wrong.verified, wrong.n) },
  mutants: {
    ...allMut,
    caughtRate: rate(allMut.n - allMut.verified, allMut.n),
    refutedRate: rate(allMut.refuted, allMut.n),
    byKind: Object.fromEntries(
      Object.entries(mutantsOfVerified).map(([kind, c]) => [
        kind,
        { ...c, caughtRate: rate(c.n - c.verified, c.n), refutedRate: rate(c.refuted, c.n) },
      ]),
    ),
  },
  mode: blind ? "blind (aggregates only)" : "development",
  ...(blind ? {} : { escapes, notVerifiedOrWrong: notes }),
};
console.log(JSON.stringify(report, null, 2));
