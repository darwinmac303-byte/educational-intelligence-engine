/**
 * Validates the source registry and the publishers file.
 *
 *   node scripts/content-check.ts
 *
 * Fails on any schema error or registry error (warnings are printed).
 */
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { permittedUses } from "../src/server/content/policy.ts";
import {
  checkRegistry,
  parseRegistry,
  publishersFileSchema,
  toSourceRights,
} from "../src/server/content/registry.ts";

const SOURCES = "content/registry/sources.yaml";
const PUBLISHERS = "content/registry/publishers.yaml";

let failed = false;
const registry = parseRegistry(parse(readFileSync(SOURCES, "utf8")));
for (const i of checkRegistry(registry)) {
  console[i.severity === "error" ? "error" : "warn"](`${i.severity}: ${i.source}: ${i.message}`);
  if (i.severity === "error") failed = true;
}
const publishers = publishersFileSchema.safeParse(parse(readFileSync(PUBLISHERS, "utf8")));
if (!publishers.success) {
  console.error(`error: ${PUBLISHERS}: ${publishers.error.message}`);
  failed = true;
}

console.log(`${SOURCES}: ${registry.sources.length} sources`);
for (const s of registry.sources) {
  const uses = permittedUses(toSourceRights(s));
  console.log(
    `  ${s.code.padEnd(40)} ${s.tier.padEnd(16)} ${uses.length ? uses.join(", ") : "(nothing permitted)"}`,
  );
  // Advisory per-use reading of the terms; it grants nothing.
  const assessed = Object.entries(s.use_assessment?.uses ?? {});
  if (assessed.length) {
    const by = (st: string) =>
      assessed
        .filter(([, a]) => a.status === st)
        .map(([u]) => u)
        .join(", ") || "-";
    const review = assessed.filter(([, a]) => a.legal_review).map(([u]) => u);
    console.log(`      without licence: ${by("allowed_without_licence")}`);
    console.log(`      unclear:         ${by("unclear_pending_legal_review")}`);
    console.log(
      `      need permission: ${[by("needs_permission"), by("prohibited_without_permission")].filter((x) => x !== "-").join(", ")}`,
    );
    console.log(`      legal review:    ${review.join(", ") || "-"}`);
  }
}
if (publishers.success)
  console.log(`${PUBLISHERS}: ${publishers.data.publishers.length} publishers, none licensed`);
process.exit(failed ? 1 : 0);
