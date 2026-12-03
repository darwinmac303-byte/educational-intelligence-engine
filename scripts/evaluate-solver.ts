/**
 * EIE-03 evaluation: solved / abstained counts per track, agreement of the
 * solved values with the set's key, and a check that no answer is shown as
 * correct (no verdict exists before EIE-04).
 *
 *   node scripts/evaluate-solver.ts [set.yaml]      (default: the dev set)
 *   node scripts/evaluate-solver.ts --validate-only <set.yaml>
 *
 * A set is blind when EIE_BLIND_EVAL=1, its path contains "blind" or
 * "heldout", or it declares `blind: true`. Blind mode prints aggregates
 * only, and is decided before parsing so a YAML error cannot leak items.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { qrId, showableAsCorrect, withPart } from "../src/server/engine/qr/invariants.ts";
import type { QuestionRepresentation } from "../src/server/engine/qr/types.ts";
import { solveQuestion, SOLVER_VERSION } from "../src/server/engine/solver/solver.ts";
import {
  scoreItem,
  solverSetSchema,
  tally,
  type ItemOutcome,
} from "../src/server/engine/solver/score.ts";
import { understand, UNDERSTANDING_VERSION } from "../src/server/engine/understand/understand.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";

const args = process.argv.slice(2);
const validateOnly = args.includes("--validate-only");
const path = args.find((a) => !a.startsWith("--")) ?? "eval/engine/solver-dev-v1.yaml";
const raw = readFileSync(path, "utf8");
const blindBeforeParse =
  process.env.EIE_BLIND_EVAL === "1" ||
  /blind|heldout/i.test(path) ||
  /^blind:\s*true\b/m.test(raw);
let doc: unknown;
try {
  doc = parse(raw, { prettyErrors: false });
} catch (e) {
  console.error(blindBeforeParse ? "set is not valid YAML" : String(e));
  process.exit(1);
}
const blind =
  blindBeforeParse ||
  (typeof doc === "object" && doc !== null && (doc as { blind?: unknown }).blind === true);
const parsed = solverSetSchema.safeParse(doc);
if (!parsed.success) {
  // Zod issues can quote received values; a file that mentions "blind" at all gets a count only.
  console.error(
    blind || /blind/i.test(raw)
      ? `set does not validate: ${parsed.error.issues.length} issue(s)`
      : JSON.stringify(parsed.error.issues, null, 2),
  );
  process.exit(1);
}
const set = parsed.data;
if (validateOnly) {
  console.log(JSON.stringify({ set: set.set, items: set.items.length, valid: true }));
  process.exit(0);
}

const k = loadKnowledge();
if (!k.ok) {
  console.error(k.problems.join("\n"));
  process.exit(1);
}
const kb = { version: k.version, formulas: k.base.formulas, constants: k.base.constants };

let shownAsCorrect = 0;
const rows = set.items.map((item) => {
  const u = understand(item.stem);
  const out = solveQuestion({ stem: item.stem, quantities: u.quantities, target: u.target }, kb);
  // The QR as it stands after EIE-03: a solution, no verdict. It must not be showable.
  let qr: QuestionRepresentation = {
    qrVersion: 1,
    id: qrId(item.stem),
    text: { stem: item.stem },
    track: item.track,
    quantities: u.quantities,
    target: u.target,
    concepts: [],
    provenance: {
      source: "eie-eval",
      tier: "internal",
      permittedUses: ["store", "display", "model_evaluation"],
      aiGenerated: false,
    },
    trace: [],
  };
  if (out.status === "solved")
    qr = withPart(
      qr,
      "EIE-03",
      { solution: out.graph },
      { version: SOLVER_VERSION, outcome: "ok", used: [...out.used] },
    );
  if (showableAsCorrect(qr)) shownAsCorrect++;
  return { item, out, outcome: scoreItem(item, out) as ItemOutcome };
});

const tracks = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;
const round = (x: number | null) => (x === null ? null : Math.round(x * 10000) / 10000);
const fmt = (o: readonly ItemOutcome[]) => {
  const t = tally(o);
  return { ...t, coverage: round(t.coverage), precision: round(t.precision) };
};
const reasons: Record<string, number> = {};
for (const r of rows)
  if (r.out.status === "abstained") reasons[r.out.reason] = (reasons[r.out.reason] ?? 0) + 1;

const report: Record<string, unknown> = {
  set: set.set,
  sha256: createHash("sha256").update(raw).digest("hex"),
  engine: { solver: SOLVER_VERSION, understanding: UNDERSTANDING_VERSION, knowledge: k.version },
  mode: blind ? "blind (aggregates only)" : "development",
  evidence: "engineering indicator (agent-written key); not EIE-04 verification, not human review",
  shownAsCorrect,
  overall: fmt(rows.map((r) => r.outcome)),
  byTrack: Object.fromEntries(
    tracks.map((t) => [t, fmt(rows.filter((r) => r.item.track === t).map((r) => r.outcome))]),
  ),
  abstainReasons: reasons,
};
if (!blind)
  report.items = rows
    .filter((r) => r.outcome !== "correct" && r.outcome !== "correct_abstain")
    .map((r) => ({
      id: r.item.id,
      outcome: r.outcome,
      got:
        r.out.status === "solved"
          ? `${r.out.value} ${r.out.unit} (${r.out.symbol})`
          : `${r.out.reason}: ${r.out.detail}`,
      expect:
        r.item.expect === "abstain" ? "abstain" : `${r.item.expect.value} ${r.item.expect.unit}`,
    }));
console.log(JSON.stringify(report, null, 2));
if (shownAsCorrect > 0) process.exit(2);
