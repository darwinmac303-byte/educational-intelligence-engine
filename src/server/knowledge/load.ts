/**
 * Reads the canonical Knowledge Layer files (knowledge/*.yaml) and the
 * context they are checked against. Node-only (filesystem); used by
 * scripts/dev/validate-data.ts, scripts/build-knowledge-seed.ts and tests.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { parseRegistry, sourceIndex } from "../content/registry.ts";
import { CONCEPT_CARDS, CONCEPTS } from "../engine/index.ts";
import type { KnowledgeBase, KnowledgeContext } from "./check.ts";
import {
  reviewersFileSchema,
  conceptGraphFileSchema,
  STORES,
  storeFileSchema,
  type StoreName,
  type Track,
} from "./schema.ts";

export const KNOWLEDGE_DIR = "knowledge";
const FILES: readonly (StoreName | "concept-graph")[] = [
  "sub-concepts",
  "concept-graph",
  "formulas",
  "constants",
  "elements",
  "fact-cards",
  "misconceptions",
  "solution-bank",
];

export type LoadResult =
  { ok: true; base: KnowledgeBase; version: string } | { ok: false; problems: string[] };

/** Parse every store file against its schema. `version` hashes all files. */
export function loadKnowledge(dir: string = KNOWLEDGE_DIR): LoadResult {
  const problems: string[] = [];
  const hash = createHash("sha256");
  const raw: Record<string, unknown> = {};
  for (const name of FILES) {
    const path = join(dir, `${name}.yaml`);
    try {
      const text = readFileSync(path, "utf8");
      hash.update(`${name}\u0000${text}\u0000`);
      raw[name] = parse(text);
    } catch (e) {
      problems.push(`${path}: ${(e as Error).message}`);
    }
  }
  if (problems.length) return { ok: false, problems };

  const store = <N extends StoreName>(name: N) => {
    const r = storeFileSchema(STORES[name]).safeParse(raw[name]);
    if (!r.success) {
      for (const i of r.error.issues)
        problems.push(`${dir}/${name}.yaml: ${i.path.join(".")}: ${i.message}`);
      return [];
    }
    if (r.data.store !== name) problems.push(`${dir}/${name}.yaml: store must be "${name}"`);
    return r.data.entries;
  };
  const graph = conceptGraphFileSchema.safeParse(raw["concept-graph"]);
  if (!graph.success)
    for (const i of graph.error.issues)
      problems.push(`${dir}/concept-graph.yaml: ${i.path.join(".")}: ${i.message}`);

  const base: KnowledgeBase = {
    subConcepts: store("sub-concepts"),
    edges: graph.success ? graph.data.edges : [],
    formulas: store("formulas"),
    constants: store("constants"),
    elements: store("elements"),
    factCards: store("fact-cards"),
    misconceptions: store("misconceptions"),
    solutionBank: store("solution-bank"),
  } as KnowledgeBase;
  if (problems.length) return { ok: false, problems };
  return { ok: true, base, version: hash.digest("hex").slice(0, 16) };
}

/** The concept library, per-track concept cards and the source registry. */
export function knowledgeContext(
  registryPath = "content/registry/sources.yaml",
  reviewersPath = `${KNOWLEDGE_DIR}/reviewers.yaml`,
): KnowledgeContext {
  const reviewers = reviewersFileSchema.parse(parse(readFileSync(reviewersPath, "utf8"))).reviewers;
  const registry = parseRegistry(parse(readFileSync(registryPath, "utf8")));
  const cards: Partial<Record<Track, Readonly<Record<string, readonly string[]>>>> = {};
  // A track without a syllabus map has no cards and cannot be mapped (JEE Advanced today).
  for (const [track, c] of Object.entries(CONCEPT_CARDS) as [Track, Record<string, string[]>][])
    if (Object.keys(c).length > 0) cards[track] = c;
  return {
    concepts: new Map(CONCEPTS.map((c) => [c.id, c.subject])),
    cards,
    sources: sourceIndex(registry),
    reviewers: new Set(reviewers),
  };
}
