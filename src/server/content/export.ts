import type { Manifest, ManifestSegment } from "./pipeline.ts";
import { attributionFor, gate, requiredUses, today, type ContentUse } from "./policy.ts";
import { sourceIndex, toSourceRights, type Registry } from "./registry.ts";

/**
 * Policy-filtered exports from extraction manifests: training sets,
 * retrieval-index inputs and evaluation sets. The only sanctioned way to
 * move extracted content anywhere.
 *
 * Rights are re-checked against the CURRENT registry, not the snapshot in
 * the manifest, so a withdrawn or expired licence takes effect at once.
 *
 * Hosted models: while EIE's models are hosted APIs, retrieval, evaluation
 * and training send the text to an external AI provider, so they also
 * require `third_party_ai_processing` unless the caller states the model
 * runs on EIE's own infrastructure (`requiredUses` in policy.ts).
 */

export type ExportRow = {
  readonly source: string;
  readonly tier: string;
  readonly documentSha256: string;
  readonly ordinal: number;
  readonly kind: ManifestSegment["kind"];
  readonly pageStart: number;
  readonly chapterLabel: string | null;
  readonly content: string;
  readonly contentHash: string;
  readonly attribution: string | null;
};

export type ExportReport = {
  readonly use: ContentUse;
  readonly requiredUses: readonly ContentUse[];
  readonly onDate: string;
  readonly rows: readonly ExportRow[];
  readonly refusedBySource: Readonly<Record<string, { segments: number; reason: string }>>;
  readonly duplicatesDropped: number;
};

export type ExportOptions = {
  readonly onDate?: string;
  /** The model that reads the rows runs on EIE infrastructure, not an external provider. */
  readonly selfHostedModel?: boolean;
  readonly kinds?: readonly ManifestSegment["kind"][];
};

export function exportSegments(
  manifests: readonly Manifest[],
  registry: Registry,
  use: ContentUse,
  opts: ExportOptions = {},
): ExportReport {
  if (use === "store") throw new Error("store is not an export purpose");
  const onDate = opts.onDate ?? today();
  const required = requiredUses(use, { selfHostedModel: opts.selfHostedModel });
  const sources = sourceIndex(registry);
  type Item = { m: Manifest; s: ManifestSegment };
  let items: Item[] = manifests.flatMap((m) => m.segments.map((s) => ({ m, s })));
  if (opts.kinds) items = items.filter((i) => opts.kinds!.includes(i.s.kind));

  const refusedBySource: Record<string, { segments: number; reason: string }> = {};
  for (const u of required) {
    const g = gate(
      items,
      u,
      (i) => {
        const entry = sources.get(i.m.source.code);
        return entry ? toSourceRights(entry) : undefined;
      },
      onDate,
    );
    for (const r of g.refused) {
      const k = r.item.m.source.code;
      const prev = refusedBySource[k];
      refusedBySource[k] = {
        segments: (prev?.segments ?? 0) + 1,
        reason: prev?.reason ?? r.reason,
      };
    }
    items = g.allowed;
  }

  const seen = new Set<string>();
  const rows: ExportRow[] = [];
  let duplicatesDropped = 0;
  for (const { m, s } of items) {
    if (seen.has(s.contentHash)) {
      duplicatesDropped++;
      continue;
    }
    seen.add(s.contentHash);
    const entry = sources.get(m.source.code)!;
    rows.push({
      source: m.source.code,
      tier: entry.tier,
      documentSha256: m.document.sha256,
      ordinal: s.ordinal,
      kind: s.kind,
      pageStart: s.pageStart,
      chapterLabel: s.chapterLabel,
      content: s.content,
      contentHash: s.contentHash,
      attribution: attributionFor(toSourceRights(entry), use, onDate),
    });
  }
  return { use, requiredUses: required, onDate, rows, refusedBySource, duplicatesDropped };
}
