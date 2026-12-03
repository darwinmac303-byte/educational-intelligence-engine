/**
 * Exports extracted segments for one purpose, after re-checking rights
 * against the CURRENT registry.
 *
 *   node scripts/content-export.ts --use <ai_training|ai_retrieval|model_evaluation|derive_questions|display|external_share|third_party_ai_processing> \
 *     [--self-hosted-model] \
 *     --out <file.jsonl> <manifest.json>...
 *
 * Writes only permitted segments (JSON Lines, with attribution) and prints
 * what was refused and why. Exit 4 when nothing at all was permitted.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parse } from "yaml";
import { exportSegments } from "../src/server/content/export.ts";
import type { Manifest } from "../src/server/content/pipeline.ts";
import { CONTENT_USES, type ContentUse } from "../src/server/content/policy.ts";
import { parseRegistry } from "../src/server/content/registry.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    use: { type: "string" },
    out: { type: "string" },
    registry: { type: "string", default: "content/registry/sources.yaml" },
    "self-hosted-model": { type: "boolean", default: false },
  },
});
const use = values.use as ContentUse | undefined;
if (
  !use ||
  !CONTENT_USES.includes(use) ||
  use === "store" ||
  !values.out ||
  positionals.length === 0
) {
  console.error(
    "usage: node scripts/content-export.ts --use <purpose> --out <file.jsonl> <manifest.json>...",
  );
  process.exit(2);
}
const registry = parseRegistry(parse(readFileSync(values.registry, "utf8")));
const manifests = positionals.map((p) => JSON.parse(readFileSync(p, "utf8")) as Manifest);
const report = exportSegments(manifests, registry, use, {
  selfHostedModel: values["self-hosted-model"],
});
writeFileSync(
  values.out,
  report.rows.map((r) => JSON.stringify(r)).join("\n") + (report.rows.length ? "\n" : ""),
);
console.log(
  JSON.stringify(
    {
      use,
      requiredUses: report.requiredUses,
      exported: report.rows.length,
      duplicatesDropped: report.duplicatesDropped,
      refusedBySource: report.refusedBySource,
      out: values.out,
    },
    null,
    2,
  ),
);
process.exit(report.rows.length === 0 ? 4 : 0);
