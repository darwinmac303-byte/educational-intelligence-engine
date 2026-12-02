/**
 * Extracts one document of a registered source into a manifest.
 *
 *   node scripts/content-ingest.ts --source <code> --file <path.pdf|.txt|.md> \
 *     [--out content/work] [--tracks JEE_MAIN,NEET_UG] [--no-ocr]
 *
 * Refuses (exit 3) unless the registry records an active licence that
 * permits storing the source. The manifest is written to --out (default
 * content/work/, git-ignored): extracted text never goes into git.
 * --tracks loads syllabi from the LOCAL Supabase stack for chapter
 * suggestions.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { parse } from "yaml";
import { ingestFile, RightsError } from "../src/server/content/pipeline.ts";
import { parseRegistry, sourceIndex } from "../src/server/content/registry.ts";
import { localTrackIndexes } from "./lib/local-syllabus.ts";

const { values } = parseArgs({
  options: {
    source: { type: "string" },
    file: { type: "string" },
    out: { type: "string", default: "content/work" },
    registry: { type: "string", default: "content/registry/sources.yaml" },
    tracks: { type: "string" },
    "no-ocr": { type: "boolean", default: false },
  },
});
if (!values.source || !values.file) {
  console.error(
    "usage: node scripts/content-ingest.ts --source <code> --file <path> [--out dir] [--tracks A,B] [--no-ocr]",
  );
  process.exit(2);
}
const registry = parseRegistry(parse(readFileSync(values.registry, "utf8")));
const source = sourceIndex(registry).get(values.source);
if (!source) {
  console.error(
    `Source ${values.source} is not in ${values.registry}. Register it (with its licence) first.`,
  );
  process.exit(2);
}
const syllabi = values.tracks ? await localTrackIndexes(values.tracks.split(",")) : undefined;
try {
  const started = Date.now();
  const manifest = ingestFile(source, values.file, {
    ocr: !values["no-ocr"],
    ...(syllabi ? { syllabi } : {}),
  });
  mkdirSync(values.out, { recursive: true });
  const outPath = join(
    values.out,
    `${source.code}.${manifest.document.sha256.slice(0, 12)}.manifest.json`,
  );
  writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const ocrPages = manifest.pages.filter((p) => p.method === "ocr").length;
  console.log(
    JSON.stringify(
      {
        manifest: outPath,
        pages: manifest.document.pages,
        ocrPages,
        needsOcr: manifest.needsOcr.length,
        stats: manifest.stats,
        permittedUses: manifest.permittedUses,
        seconds: Math.round((Date.now() - started) / 100) / 10,
      },
      null,
      2,
    ),
  );
} catch (e) {
  if (e instanceof RightsError) {
    console.error(`REFUSED: ${e.message}`);
    process.exit(3);
  }
  throw e;
}
