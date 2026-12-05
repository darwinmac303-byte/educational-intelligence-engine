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
import {
  checkExamSourceRegistry,
  countBySourceClass,
  examSourceRegistrySchema,
} from "../src/server/content/examSources.ts";

const SOURCES = "content/registry/sources.yaml";
const PUBLISHERS = "content/registry/publishers.yaml";
const EXAM_SOURCES = "content/registry/exam_sources.yaml";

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

// Examination Source Registry (inventory only; grants nothing).
const exam = examSourceRegistrySchema.safeParse(parse(readFileSync(EXAM_SOURCES, "utf8")));
if (!exam.success) {
  console.error(`error: ${EXAM_SOURCES}: ${exam.error.message}`);
  failed = true;
} else {
  for (const i of checkExamSourceRegistry(exam.data)) {
    console[i.severity === "error" ? "error" : "warn"](`${i.severity}: ${i.id}: ${i.message}`);
    if (i.severity === "error") failed = true;
  }
  const d = exam.data.documents;
  console.log(
    `${EXAM_SOURCES}: ${d.length} documents (${d.filter((x) => x.retrieval === "hashed").length} hashed), ` +
      `${exam.data.gaps.length} gaps, ${exam.data.discrepancies.filter((x) => x.status === "open").length} open discrepancies, ` +
      `${exam.data.unverified_copies.length} third-party copies (never official), ` +
      `${exam.data.archived_official.length} archived official copies (no longer served), ` +
      `${exam.data.third_party_catalogue.length} third-party sources surveyed, ` +
      `${exam.data.owner_supplied.length} owner uploads awaiting review, ` +
      "none in the Knowledge Layer",
  );
  const c = countBySourceClass(exam.data);
  console.log(
    `${EXAM_SOURCES}: by source class: official ${c.official}, verified third-party ${c.verified_third_party}, ` +
      `unverified third-party ${c.unverified_third_party}, owner-supplied awaiting review ${c.owner_supplied_awaiting_review}`,
  );
}
process.exit(failed ? 1 : 0);
