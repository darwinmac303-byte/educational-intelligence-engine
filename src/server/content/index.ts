// Knowledge infrastructure: source registry, rights policy, extraction
// pipeline and policy-filtered exports (docs/CONTENT_PIPELINE.md §6).
export * from "./policy.ts";
export * from "./registry.ts";
export { buildManifest, ingestFile, RightsError, EXTRACTOR, type Manifest } from "./pipeline.ts";
export { exportSegments, type ExportReport, type ExportRow } from "./export.ts";
export { loadManifest, syncRegistry } from "./load-service.ts";
