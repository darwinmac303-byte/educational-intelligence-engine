/**
 * EIE-01 evaluation: format accuracy, quantity P/R/F1, target kind and unit
 * accuracy, per track and overall.
 *
 *   node scripts/evaluate-understanding.ts [set.yaml]      (default: the dev set)
 *   node scripts/evaluate-understanding.ts eval/engine/understanding-blind-v1.yaml
 *   node scripts/evaluate-understanding.ts --validate-only <set.yaml>
 *
 * A set is blind when EIE_BLIND_EVAL=1, its path contains "blind", or it
 * declares `blind: true`.
 * Blind mode prints aggregates only: no item ids, stems, labels or
 * per-item predictions, so a blind run cannot leak items into the tuning
 * loop. Sets labelled by an agent give engineering indicators only; the
 * release gate needs a human-reviewed blind set (EIE-01_ANNOTATION.md).
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parse } from "yaml";
import {
  understand,
  UNDERSTANDING_RELEASE_GATE,
  UNDERSTANDING_VERSION,
} from "../src/server/engine/understand/understand.ts";
import {
  aggregate,
  parseSetSchema,
  scoreItem,
  type ItemScore,
} from "../src/server/engine/understand/score.ts";

const args = process.argv.slice(2);
const validateOnly = args.includes("--validate-only");
const path = args.find((a) => !a.startsWith("--")) ?? "eval/engine/understanding-dev.yaml";
const raw = readFileSync(path, "utf8");
// Fail closed: a set is blind if the caller says so, its path says so, or
// the file says so. Nothing item-level is printed for a blind set, and no
// flag turns that off. Decided before parsing, so a YAML error (whose
// message quotes source lines) cannot leak items either.
const blindBeforeParse =
  process.env.EIE_BLIND_EVAL === "1" || /blind/i.test(path) || /^blind:\s*true\b/m.test(raw);
let doc: unknown;
try {
  doc = parse(raw, { prettyErrors: false });
} catch (e) {
  console.error(blindBeforeParse ? "set is not valid YAML" : String(e));
  process.exit(1);
}
const declaredBlind =
  typeof doc === "object" && doc !== null && (doc as { blind?: unknown }).blind === true;
const blind = blindBeforeParse || declaredBlind;

const parsed = parseSetSchema.safeParse(doc);
if (!parsed.success) {
  // Zod issue paths name item indexes and fields; for a blind set print only a count.
  console.error(
    blind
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

const scores: ItemScore[] = set.items.map((item) =>
  scoreItem(item, understand(item.stem, item.options)),
);
const tracks = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;
const round = (x: number) => Math.round(x * 10000) / 10000;
const fmt = (a: ReturnType<typeof aggregate>) =>
  Object.fromEntries(
    Object.entries(a).map(([k, v]) => [k, k === "n" || v === null ? v : round(v)]),
  );

const report: Record<string, unknown> = {
  set: set.set,
  sha256: createHash("sha256").update(raw).digest("hex"),
  engine: UNDERSTANDING_VERSION,
  mode: blind ? "blind (aggregates only)" : "development",
  evidence: "engineering indicator (agent-labelled); not release-gate evidence",
  gate: UNDERSTANDING_RELEASE_GATE,
  overall: fmt(aggregate(scores)),
  byTrack: Object.fromEntries(
    tracks.map((t) => [t, fmt(aggregate(scores.filter((s) => s.track === t)))]),
  ),
};

if (!blind) {
  const items = new Map(set.items.map((i) => [i.id, i]));
  report.misses = scores
    .filter(
      (s) =>
        !s.formatOk ||
        s.tp !== s.gold ||
        s.tp !== s.predicted ||
        !s.targetKindOk ||
        !s.targetUnitOk,
    )
    .map((s) => {
      const item = items.get(s.id)!;
      const u = understand(item.stem, item.options);
      return {
        id: s.id,
        format: s.formatOk
          ? undefined
          : `${item.format} → ${s.predictedFormat} (${u.format.reason})`,
        quantities:
          s.tp === s.gold && s.tp === s.predicted
            ? undefined
            : {
                gold: item.quantities.map((q) => `${q.value} ${q.unit}`),
                predicted: u.quantities.map((q) => `${q.value} ${q.unit}`),
              },
        target:
          s.targetKindOk && s.targetUnitOk
            ? undefined
            : { gold: item.target, predicted: { kind: u.target.kind, unit: u.target.unit } },
      };
    });
}

console.log(JSON.stringify(report, null, 2));
