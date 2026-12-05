import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import type { SyllabusIndex } from "../engine/index.ts";
import {
  classifyQuestionType,
  heuristicDifficulty,
  suggestChapter,
  type ChapterSuggestion,
} from "./extract/classify-segment.ts";
import { extractFormulas, type FormulaSpan } from "./extract/formula.ts";
import { normaliseText, stripRunningLines } from "./extract/normalise.ts";
import { detectStructure, type SegmentKind, type TocEntry } from "./extract/structure.ts";
import {
  extractPdf,
  extractText,
  type ExtractOptions,
  type PageText,
  type RawExtraction,
  type ToolInfo,
} from "./extract/tools.ts";
import { permits, permittedUses, today, type ContentUse } from "./policy.ts";
import { toSourceRights, type SourceEntry } from "./registry.ts";

/**
 * The ingestion pipeline for one document of one registered source:
 *
 *   rights gate (store) → text layer / OCR → normalise → strip running
 *   headers → structure (chapters, sections, questions, solutions, keys)
 *   → formulas → question type, difficulty, chapter suggestions → manifest
 *
 * The manifest is the pipeline's only output. Every segment carries its
 * provenance (source, document hash, pages, rule) and the uses its source
 * permitted on the extraction date. Loading it into the database
 * (load-service.ts) re-checks rights there, so a manifest cannot be used to
 * smuggle content past the database gates.
 */

export const EXTRACTOR = { name: "eie-content-extract", version: "1.0.0" } as const;

export type ManifestSegment = {
  readonly ordinal: number;
  readonly kind: SegmentKind | "formula";
  readonly content: string;
  readonly contentHash: string;
  readonly pageStart: number;
  readonly pageEnd: number;
  readonly chapterLabel: string | null;
  readonly sectionLabel: string | null;
  readonly metadata: Record<string, unknown>;
};

export type Manifest = {
  readonly manifestVersion: 1;
  readonly generatedOn: string;
  readonly extractor: typeof EXTRACTOR & { readonly tools: readonly ToolInfo[] };
  readonly source: {
    readonly code: string;
    readonly tier: SourceEntry["tier"];
    readonly title: string;
    readonly publisher: string;
    readonly authors: readonly string[];
    readonly edition: string | null;
    readonly publicationYear: number | null;
    readonly isbn: string | null;
  };
  /** Uses the source permitted on generatedOn. Exports re-check against the live registry. */
  readonly permittedUses: readonly ContentUse[];
  readonly document: {
    readonly fileName: string;
    readonly sha256: string;
    readonly sizeBytes: number;
    readonly mimeType: "application/pdf" | "text/plain" | "text/markdown";
    readonly pages: number;
  };
  readonly pages: readonly {
    page: number;
    method: PageText["method"];
    ocrConfidence?: number;
  }[];
  readonly needsOcr: readonly number[];
  readonly stats: Readonly<Record<string, number>>;
  readonly segments: readonly ManifestSegment[];
};

export type PipelineOptions = ExtractOptions & {
  /** Syllabus index per track code, for chapter suggestions. */
  readonly syllabi?: Readonly<Record<string, SyllabusIndex>>;
  readonly onDate?: string;
};

export class RightsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RightsError";
  }
}

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

function mimeFor(path: string): Manifest["document"]["mimeType"] {
  const ext = extname(path).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".md" || ext === ".markdown") return "text/markdown";
  if (ext === ".txt") return "text/plain";
  throw new Error(`Unsupported file type ${ext}; supported: .pdf, .txt, .md`);
}

export type SegmentContext = {
  /** Table of contents, when the source has one. */
  readonly chapters?: readonly TocEntry[];
  readonly subjects: readonly string[];
  readonly syllabi?: Readonly<Record<string, SyllabusIndex>>;
};

/**
 * Turns extracted pages into segments (normalise, strip running lines,
 * structure, formulas, question type, chapter suggestions). Does no rights
 * check: callers check rights first (buildManifest here, the database for
 * uploaded material).
 */
export function segmentPages(
  raw: RawExtraction,
  ctx: SegmentContext,
): { segments: ManifestSegment[]; stats: Record<string, number> } {
  const cleaned = stripRunningLines(raw.pages.map((p) => normaliseText(p.text)));
  const pages = raw.pages.map((p, i) => ({ page: p.page, text: cleaned[i] ?? "" }));
  const structure = detectStructure(pages, ctx.chapters ?? []);

  const segments: ManifestSegment[] = [];
  const stats: Record<string, number> = {};
  const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);
  const chapterText = new Map<string, string[]>();

  for (const s of structure) {
    const content = s.lines.join("\n").trim() || (s.kind === "answer_key" ? "(answer key)" : "");
    if (!content) continue;
    const metadata: Record<string, unknown> = { ...s.metadata };
    if (s.chapterLabel) {
      const acc = chapterText.get(s.chapterLabel) ?? [];
      acc.push(content);
      chapterText.set(s.chapterLabel, acc);
    }
    const formulas: FormulaSpan[] = s.kind === "answer_key" ? [] : extractFormulas(content);
    if (formulas.length) {
      metadata.formulas = formulas.map((f) => ({
        text: f.text,
        latex: f.latex,
        checkable: f.checkable,
        expressions: f.expressions,
      }));
      stats.formulas = (stats.formulas ?? 0) + formulas.length;
      stats.formulas_checkable =
        (stats.formulas_checkable ?? 0) + formulas.filter((f) => f.checkable).length;
    }
    if (s.kind === "question") {
      const options = metadata.options as Record<string, string> | undefined;
      const answer = metadata.answer as string | undefined;
      const type = classifyQuestionType(content, options, answer);
      metadata.questionType = type;
      metadata.difficulty = heuristicDifficulty(type.type, content);
      if (ctx.syllabi) {
        const suggestions: Record<string, ChapterSuggestion> = {};
        const text = `${content} ${Object.values(options ?? {}).join(" ")}`;
        for (const [track, index] of Object.entries(ctx.syllabi)) {
          suggestions[track] = suggestChapter(
            index,
            text,
            ctx.subjects.length === 1 ? ctx.subjects[0] : undefined,
          );
        }
        metadata.chapterSuggestions = suggestions;
      }
    }
    bump(s.kind);
    segments.push({
      ordinal: segments.length,
      kind: s.kind,
      content,
      contentHash: sha(content),
      pageStart: s.pageStart,
      pageEnd: s.pageEnd,
      chapterLabel: s.chapterLabel,
      sectionLabel: s.sectionLabel,
      metadata,
    });
  }

  // Chapter-level suggestions use the whole chapter's text, which is far
  // more reliable than a single question.
  if (ctx.syllabi) {
    for (const seg of segments) {
      if (seg.kind !== "chapter_heading" || !seg.chapterLabel) continue;
      const text = (chapterText.get(seg.chapterLabel) ?? []).join(" ").slice(0, 20000);
      const suggestions: Record<string, ChapterSuggestion> = {};
      for (const [track, index] of Object.entries(ctx.syllabi)) {
        suggestions[track] = suggestChapter(
          index,
          text,
          ctx.subjects.length === 1 ? ctx.subjects[0] : undefined,
        );
      }
      seg.metadata.chapterSuggestions = suggestions;
    }
  }

  return { segments, stats };
}

/** Runs the pipeline on pages that were already extracted (also used by tests). */
export function buildManifest(
  source: SourceEntry,
  doc: Manifest["document"],
  raw: RawExtraction,
  opts: PipelineOptions = {},
): Manifest {
  const onDate = opts.onDate ?? today();
  const rights = toSourceRights(source);
  if (!permits(rights, "store", onDate)) {
    throw new RightsError(
      `${source.code}: no active licence permits storing or extracting this source (tier ${source.tier}). ` +
        "Record a rights decision in content/registry/sources.yaml first.",
    );
  }

  const { segments, stats } = segmentPages(raw, {
    chapters: source.chapters,
    subjects: source.subjects,
    ...(opts.syllabi ? { syllabi: opts.syllabi } : {}),
  });

  return {
    manifestVersion: 1,
    generatedOn: onDate,
    extractor: { ...EXTRACTOR, tools: raw.tools },
    source: {
      code: source.code,
      tier: source.tier,
      title: source.title,
      publisher: source.publisher,
      authors: source.authors,
      edition: source.edition ?? null,
      publicationYear: source.publication_year ?? null,
      isbn: source.isbn ?? null,
    },
    permittedUses: permittedUses(rights, onDate),
    document: doc,
    pages: raw.pages.map((p) => ({
      page: p.page,
      method: p.method,
      ...(p.ocrConfidence !== undefined ? { ocrConfidence: p.ocrConfidence } : {}),
    })),
    needsOcr: raw.needsOcr,
    stats,
    segments,
  };
}

/** Full pipeline from a file on disk. */
export function ingestFile(
  source: SourceEntry,
  path: string,
  opts: PipelineOptions = {},
): Manifest {
  // Check rights before reading the file at all.
  if (!permits(toSourceRights(source), "store", opts.onDate ?? today())) {
    throw new RightsError(
      `${source.code}: no active licence permits storing or extracting this source (tier ${source.tier}).`,
    );
  }
  const mimeType = mimeFor(path);
  const bytes = readFileSync(path);
  const raw = mimeType === "application/pdf" ? extractPdf(path, opts) : extractText(path);
  const doc: Manifest["document"] = {
    fileName: basename(path),
    sha256: sha(bytes),
    sizeBytes: statSync(path).size,
    mimeType,
    pages: raw.pages.length,
  };
  return buildManifest(source, doc, raw, opts);
}
