import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildIndex } from "../engine/classify";
import { exportSegments } from "./export";
import { detectTools } from "./extract/tools";
import { buildManifest, ingestFile, RightsError, type Manifest } from "./pipeline";
import type { Registry, SourceEntry } from "./registry";
import { buildPdf, parsePgm } from "./testing/pdf";
import { SYNTHETIC_PAGES, SYNTHETIC_SOURCE, sourceWith } from "./testing/fixtures";

const tools = detectTools();
const dir = mkdtempSync(join(tmpdir(), "eie-content-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const doc = {
  fileName: "synthetic.txt",
  sha256: "a".repeat(64),
  sizeBytes: 100,
  mimeType: "text/plain" as const,
  pages: SYNTHETIC_PAGES.length,
};
const raw = {
  pages: SYNTHETIC_PAGES.map((lines, i) => ({
    page: i + 1,
    text: lines.join("\n"),
    method: "plain_text" as const,
  })),
  tools: [],
  needsOcr: [],
};

// A two-chapter synthetic syllabus, enough to test chapter suggestions.
const syllabus = buildIndex([
  {
    subjectCode: "physics",
    chapterCode: "kinematics",
    chapterName: "Kinematics",
    unitName: "Motion",
    topicCode: "kin-1",
    topicText: "uniform acceleration, free fall under gravity, velocity-time graph, displacement",
  },
  {
    subjectCode: "physics",
    chapterCode: "thermodynamics",
    chapterName: "Thermodynamics",
    unitName: "Heat",
    topicCode: "thermo-1",
    topicText: "heat engine, entropy, first law of thermodynamics, internal energy",
  },
]);

describe("rights gate", () => {
  it("refuses a source with no licence before reading anything", () => {
    const restricted = sourceWith({ code: "unlicensed-book", tier: "licensed", licences: [] });
    expect(() => buildManifest(restricted, doc, raw)).toThrow(RightsError);
    expect(() => ingestFile(restricted, "/nonexistent/file.pdf")).toThrow(RightsError);
  });
  it("refuses a non-commercial open licence left as a draft", () => {
    const nc = sourceWith({
      code: "nc-book",
      tier: "restricted",
      licences: [
        {
          code: "nc",
          basis: "open_licence",
          status: "draft",
          licence_name: "CC BY-NC-SA 4.0",
          licence_url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
          licensor: "x",
          permitted_uses: [],
          conditions: [],
          territory: "worldwide",
        },
      ],
    });
    expect(() => buildManifest(nc, doc, raw)).toThrow(/no active licence/);
  });
});

describe("manifest", () => {
  const m = buildManifest(SYNTHETIC_SOURCE, doc, raw, {
    syllabi: { JEE_MAIN: syllabus },
    onDate: "2026-12-02",
  });

  it("records provenance for the document and every segment", () => {
    expect(m.source.code).toBe("synthetic-physics-module");
    expect(m.extractor.name).toBe("eie-content-extract");
    expect(m.permittedUses).not.toContain("ai_training");
    for (const s of m.segments) {
      expect(s.contentHash).toMatch(/^[0-9a-f]{64}$/);
      expect(s.pageStart).toBeGreaterThan(0);
      expect(s.metadata.rule).toBeTypeOf("string");
    }
    expect(m.segments.map((s) => s.ordinal)).toEqual(m.segments.map((_, i) => i));
  });
  it("counts what it found", () => {
    expect(m.stats).toMatchObject({ chapter_heading: 1, question: 5, solution: 1, answer_key: 1 });
    expect(m.stats.formulas).toBeGreaterThanOrEqual(3);
  });
  it("labels question type and difficulty as heuristics", () => {
    const q1 = m.segments.find(
      (s) => s.kind === "question" && s.metadata.number === "1" && !s.metadata.worked,
    );
    expect(q1?.metadata.questionType).toMatchObject({ type: "mcq_single" });
    expect(q1?.metadata.difficulty).toMatchObject({ source: "heuristic" });
    const q3 = m.segments.find((s) => s.kind === "question" && s.metadata.number === "3");
    expect(q3?.metadata.questionType).toMatchObject({ type: "integer" });
  });
  it("suggests the chapter for the chapter and for its questions", () => {
    const ch = m.segments.find((s) => s.kind === "chapter_heading");
    expect(ch?.metadata.chapterSuggestions).toMatchObject({
      JEE_MAIN: { status: "classified", chapterCode: "kinematics", method: "bm25_syllabus" },
    });
  });
});

describe("exports", () => {
  const m = buildManifest(SYNTHETIC_SOURCE, doc, raw, { onDate: "2026-12-02" });
  const restricted: SourceEntry = sourceWith({
    code: "restricted-book",
    tier: "restricted",
    licences: [
      {
        code: "r1",
        basis: "publisher_agreement",
        status: "active",
        licence_name: "Evaluation-only agreement",
        licensor: "Publisher",
        permitted_uses: ["store", "model_evaluation", "ai_training", "display"],
        ai_decision_ref: "test fixture decision",
        conditions: [],
        territory: "worldwide",
        evidence_path: "agreements/r1.pdf",
        evidence_sha256: "b".repeat(64),
        decided_by: "rights manager",
        decided_on: "2026-12-01",
      },
    ],
  });
  const rm: Manifest = {
    ...buildManifest(
      restricted,
      { ...doc, sha256: "c".repeat(64) },
      {
        ...raw,
        pages: raw.pages.map((p) => ({
          ...p,
          text: p.text.replace("Near the surface", "In the restricted book, near the surface"),
        })),
      },
      { onDate: "2026-12-02" },
    ),
  };
  const registry: Registry = { registry_version: 1, sources: [SYNTHETIC_SOURCE, restricted] };

  it("never exports restricted content for training, even if a licence lists it", () => {
    const r = exportSegments([m, rm], registry, "ai_training", { onDate: "2026-12-02" });
    expect(r.rows).toEqual([]);
    expect(r.refusedBySource["restricted-book"]?.reason).toMatch(/never allows ai_training/);
    // Synthetic fixtures are not training data either.
    expect(r.refusedBySource["synthetic-physics-module"]?.reason).toMatch(
      /never allows ai_training/,
    );
  });
  it("requires third-party AI processing for retrieval through a hosted model", () => {
    // A licensed book whose licence grants retrieval but not third-party AI processing.
    const lic: SourceEntry = sourceWith({
      code: "licensed-book",
      tier: "licensed",
      licences: [
        {
          ...restricted.licences[0]!,
          code: "lic1",
          permitted_uses: ["store", "ai_retrieval", "external_share"],
          ai_decision_ref: null,
        },
      ],
    });
    const lm: Manifest = { ...m, source: { ...m.source, code: "licensed-book" } };
    const reg2: Registry = { registry_version: 1, sources: [lic] };
    const hosted = exportSegments([lm], reg2, "ai_retrieval", { onDate: "2026-12-02" });
    expect(hosted.requiredUses).toEqual(["ai_retrieval", "third_party_ai_processing"]);
    expect(hosted.rows).toEqual([]);
    expect(hosted.refusedBySource["licensed-book"]?.reason).toMatch(
      /no active licence permits third_party_ai_processing/,
    );
    const selfHosted = exportSegments([lm], reg2, "ai_retrieval", {
      onDate: "2026-12-02",
      selfHostedModel: true,
    });
    expect(selfHosted.rows.length).toBe(m.segments.length);
  });
  it("keeps restricted content away from hosted evaluation models", () => {
    const hosted = exportSegments([rm], registry, "model_evaluation", { onDate: "2026-12-02" });
    expect(hosted.rows).toEqual([]);
    expect(hosted.refusedBySource["restricted-book"]?.reason).toMatch(
      /never allows third_party_ai_processing/,
    );
  });
  it("allows self-hosted evaluation of restricted content and drops duplicates", () => {
    const r = exportSegments([m, m, rm], registry, "model_evaluation", {
      onDate: "2026-12-02",
      selfHostedModel: true,
    });
    // The second copy of m is dropped whole; identical text from rm is dropped too.
    expect(r.duplicatesDropped).toBeGreaterThanOrEqual(m.segments.length);
    expect(r.rows.some((x) => x.source === "restricted-book")).toBe(true);
  });
  it("re-checks the current registry, not the manifest's snapshot", () => {
    const withdrawn: Registry = {
      registry_version: 2,
      sources: [
        SYNTHETIC_SOURCE,
        {
          ...restricted,
          licences: restricted.licences.map((l) => ({ ...l, status: "withdrawn" as const })),
        },
      ],
    };
    expect(rm.permittedUses).toContain("model_evaluation");
    const r = exportSegments([rm], withdrawn, "model_evaluation", {
      onDate: "2026-12-02",
      selfHostedModel: true,
    });
    expect(r.rows).toEqual([]);
  });
});

describe.skipIf(!tools.pdftotext.version)("PDF extraction", () => {
  const pdfPath = join(dir, "synthetic.pdf");
  writeFileSync(pdfPath, buildPdf(SYNTHETIC_PAGES.map((lines) => ({ kind: "text", lines }))));

  it("extracts the text layer page by page and finds the same structure", () => {
    const m = ingestFile({ ...SYNTHETIC_SOURCE }, pdfPath, { ocr: false });
    expect(m.document.mimeType).toBe("application/pdf");
    expect(m.document.pages).toBe(3);
    expect(m.pages.every((p) => p.method === "text_layer")).toBe(true);
    expect(m.document.sha256).toMatch(/^[0-9a-f]{64}$/);
    // Helvetica in a PDF has no ² glyph mapping here, so formulas differ; structure does not.
    expect(m.stats).toMatchObject({ chapter_heading: 1, question: 5, answer_key: 1 });
  });

  it.skipIf(!tools.tesseract.version || !tools.pdftoppm.version)(
    "OCRs a scanned page that has no text layer",
    () => {
      const scanned = join(dir, "page1");
      execFileSync("pdftoppm", ["-f", "2", "-l", "2", "-r", "150", "-gray", pdfPath, scanned]);
      const pgmName = readFileSync(`${scanned}-2.pgm`);
      const img = parsePgm(pgmName);
      const imagePdf = join(dir, "scanned.pdf");
      writeFileSync(imagePdf, buildPdf([{ kind: "image", ...img }]));
      const m = ingestFile({ ...SYNTHETIC_SOURCE }, imagePdf);
      expect(m.pages[0]?.method).toBe("ocr");
      expect(m.pages[0]?.ocrConfidence).toBeGreaterThan(70);
      expect(m.extractor.tools.map((t) => t.name)).toContain("tesseract");
      const questions = m.segments.filter((s) => s.kind === "question");
      expect(questions.map((q) => q.metadata.number)).toEqual(["1", "2", "3"]);
      expect(questions[1]?.metadata.options).toMatchObject({ C: "displacement" });
    },
    60_000,
  );

  it("marks pages without a text layer as needing OCR when OCR is off", () => {
    const blank = join(dir, "blank.pdf");
    writeFileSync(
      blank,
      buildPdf([{ kind: "image", width: 10, height: 10, gray: Buffer.alloc(100, 255) }]),
    );
    const m = ingestFile({ ...SYNTHETIC_SOURCE }, blank, { ocr: false });
    expect(m.needsOcr).toEqual([1]);
  });
});
