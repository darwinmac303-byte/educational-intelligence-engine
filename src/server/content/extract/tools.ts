import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Text extraction with free, open-source command-line tools (no npm
 * dependency, no paid service; ADR-025):
 *   - Poppler `pdftotext` / `pdfinfo` / `pdftoppm` (GPL) for the text layer;
 *   - Tesseract OCR (Apache-2.0) for pages without a text layer.
 * Each is invoked with execFile (never a shell) and a fixed argument list.
 * Missing tools are reported, not worked around: a page that needs OCR on a
 * machine without Tesseract is marked `needs_ocr`.
 */

export type PageText = {
  readonly page: number;
  readonly text: string;
  readonly method: "text_layer" | "ocr" | "plain_text" | "none";
  /** Mean Tesseract word confidence (0–100) for OCR pages. */
  readonly ocrConfidence?: number;
};

export type ToolInfo = { readonly name: string; readonly version: string | null };

const RUN_OPTS = { encoding: "utf8" as const, maxBuffer: 256 * 1024 * 1024, timeout: 120_000 };

function versionOf(cmd: string, args: string[]): string | null {
  try {
    const out = execFileSync(cmd, args, { ...RUN_OPTS, stdio: ["ignore", "pipe", "pipe"] });
    return out.split("\n")[0]?.trim() || null;
  } catch (e) {
    // pdftotext -v prints to stderr and may exit 0 or 99 depending on version.
    const stderr = (e as { stderr?: string }).stderr;
    if (typeof stderr === "string" && stderr.trim()) return stderr.split("\n")[0]?.trim() ?? null;
    return null;
  }
}

export function detectTools(): {
  pdftotext: ToolInfo;
  pdftoppm: ToolInfo;
  tesseract: ToolInfo;
} {
  return {
    pdftotext: { name: "pdftotext", version: versionOf("pdftotext", ["-v"]) },
    pdftoppm: { name: "pdftoppm", version: versionOf("pdftoppm", ["-v"]) },
    tesseract: { name: "tesseract", version: versionOf("tesseract", ["--version"]) },
  };
}

/** Pages with fewer than this many letters or digits are treated as having no text layer. */
export const MIN_TEXT_CHARS = 25;

function meaningfulChars(s: string): number {
  return (s.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

export function pdfTextLayer(path: string): string[] {
  const out = execFileSync("pdftotext", ["-enc", "UTF-8", "-q", path, "-"], RUN_OPTS);
  const pages = out.split("\f");
  // pdftotext ends the last page with a form feed.
  if (pages.length > 1 && pages[pages.length - 1]?.trim() === "") pages.pop();
  return pages;
}

/** Rebuilds lines from Tesseract TSV output and returns text plus mean word confidence. */
export function parseTesseractTsv(tsv: string): { text: string; confidence: number } {
  const lines = new Map<string, string[]>();
  const confs: number[] = [];
  for (const row of tsv.split("\n").slice(1)) {
    const cols = row.split("\t");
    if (cols.length < 12 || cols[0] !== "5") continue;
    const word = cols[11]?.trim();
    const conf = Number(cols[10]);
    if (!word) continue;
    const key = `${cols[2]}.${cols[3]}.${cols[4]}`; // block.paragraph.line
    const words = lines.get(key) ?? [];
    words.push(word);
    lines.set(key, words);
    if (Number.isFinite(conf) && conf >= 0) confs.push(conf);
  }
  const text = [...lines.values()].map((w) => w.join(" ")).join("\n");
  const confidence = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0;
  return { text, confidence: Math.round(confidence * 10) / 10 };
}

export function ocrPdfPage(path: string, page: number, lang = "eng"): PageText {
  const dir = mkdtempSync(join(tmpdir(), "eie-ocr-"));
  try {
    execFileSync(
      "pdftoppm",
      ["-f", String(page), "-l", String(page), "-r", "300", "-gray", "-png", path, join(dir, "p")],
      RUN_OPTS,
    );
    const image = readdirSync(dir).find((f) => f.endsWith(".png"));
    if (!image) return { page, text: "", method: "none" };
    const tsv = execFileSync(
      "tesseract",
      [join(dir, image), "stdout", "-l", lang, "--psm", "3", "tsv"],
      { ...RUN_OPTS, stdio: ["ignore", "pipe", "ignore"] },
    );
    const { text, confidence } = parseTesseractTsv(tsv);
    return { page, text, method: "ocr", ocrConfidence: confidence };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type ExtractOptions = {
  /** Run OCR on pages without a text layer when Tesseract is installed (default true). */
  readonly ocr?: boolean;
  readonly ocrLanguage?: string;
};

export type RawExtraction = {
  readonly pages: PageText[];
  readonly tools: ToolInfo[];
  /** Pages that had no text layer and could not be OCR'd here. */
  readonly needsOcr: number[];
};

export function extractPdf(path: string, opts: ExtractOptions = {}): RawExtraction {
  const tools = detectTools();
  if (!tools.pdftotext.version) {
    throw new Error("pdftotext (Poppler) is not installed; install poppler-utils");
  }
  const layer = pdfTextLayer(path);
  const canOcr = (opts.ocr ?? true) && !!tools.tesseract.version && !!tools.pdftoppm.version;
  const pages: PageText[] = [];
  const needsOcr: number[] = [];
  layer.forEach((text, i) => {
    const page = i + 1;
    if (meaningfulChars(text) >= MIN_TEXT_CHARS) {
      pages.push({ page, text, method: "text_layer" });
    } else if (canOcr) {
      const o = ocrPdfPage(path, page, opts.ocrLanguage);
      if (meaningfulChars(o.text) > 0) pages.push(o);
      else {
        pages.push({ page, text, method: "none" });
        needsOcr.push(page);
      }
    } else {
      pages.push({ page, text, method: "none" });
      needsOcr.push(page);
    }
  });
  const used: ToolInfo[] = [tools.pdftotext];
  if (pages.some((p) => p.method === "ocr")) used.push(tools.pdftoppm, tools.tesseract);
  return { pages, tools: used, needsOcr };
}

/** Plain text or Markdown: pages are separated by form feeds, if any. */
export function extractText(path: string): RawExtraction {
  const raw = readFileSync(path, "utf8");
  const pages = raw.split("\f").map((text, i) => ({
    page: i + 1,
    text,
    method: "plain_text" as const,
  }));
  return { pages, tools: [], needsOcr: [] };
}
