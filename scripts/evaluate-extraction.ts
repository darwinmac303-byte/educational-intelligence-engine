/**
 * Extraction evaluation on GENERATED synthetic documents with known ground
 * truth. Measures, separately: text-layer extraction, OCR (two resolutions),
 * question segmentation, option and answer-key extraction, formula detection
 * and question-type classification. Free local tools only (Poppler,
 * Tesseract); no copyrighted material.
 *
 *   node scripts/evaluate-extraction.ts [--docs 6] [--seed 7] > eval/content/results/latest.json
 *
 * The generator is independent of src/server/content/testing/fixtures.ts
 * (different wording, layouts and numbering styles), but it was written by
 * the same team as the extractor, so treat the numbers as an upper bound for
 * clean, single-column, Helvetica documents, not for real scanned books.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { buildManifest, type ManifestSegment } from "../src/server/content/pipeline.ts";
import { extractPdf } from "../src/server/content/extract/tools.ts";
import { buildPdf, parsePgm } from "../src/server/content/testing/pdf.ts";
import { SYNTHETIC_SOURCE } from "../src/server/content/testing/fixtures.ts";

const { values } = parseArgs({
  options: { docs: { type: "string", default: "6" }, seed: { type: "string", default: "7" } },
});
let seed = Number(values.seed);
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

type GtQuestion = {
  number: number;
  stem: string;
  options: Record<string, string> | null;
  answer: string;
  type: string;
};
type Doc = { pages: string[][]; questions: GtQuestion[]; formulas: string[] };

const PROSE = [
  "The quantities introduced here are used throughout the rest of the module.",
  "Students should note the sign convention adopted in this section carefully.",
  "In most problems air resistance is neglected unless stated otherwise.",
  "A careful sketch of the situation usually makes the method clear.",
  "The same idea appears again when energy methods are discussed later.",
];
const FORMULAS = [
  () => `F = m × a`,
  () => `p = m × v`,
  () => `s = u × t + (1/2) × a × t²`,
  () => `E = m × c²`,
  () => `V = I × R`,
  () => `P = V × I`,
  () => `K = (1/2) × m × v²`,
  () => `x = A × sin(w × t)`,
];
type QGen = () => Omit<GtQuestion, "number">;
const QUESTIONS: QGen[] = [
  () => {
    const m = int(2, 9),
      a = int(2, 6);
    const right = m * a;
    const opts = [right, right + 2, right - 1, right * 2].sort((x, y) => x - y);
    const letters = ["a", "b", "c", "d"];
    const options = Object.fromEntries(opts.map((v, i) => [letters[i]!, `${v} N`]));
    return {
      stem: `A body of mass ${m} kg moves with acceleration ${a} m/s². The net force on it is`,
      options,
      answer: letters[opts.indexOf(right)]!,
      type: "mcq_single",
    };
  },
  () => {
    const v = int(10, 30),
      t = int(2, 8);
    return {
      stem: `A cyclist travels at a steady ${v} m/s for ${t} s. Calculate the distance covered in metres.`,
      options: null,
      answer: String(v * t),
      type: "integer",
    };
  },
  () => ({
    stem: `Prove that the work done by a constant force equals the change in kinetic energy.`,
    options: null,
    answer: "",
    type: "subjective",
  }),
  () => {
    const r = int(2, 12),
      i = int(1, 5);
    return {
      stem: `A current of ${i} A flows through a resistor of ${r} ohm. Find the potential difference across it in volts.`,
      options: null,
      answer: String(r * i),
      type: "integer",
    };
  },
  () => ({
    stem: `Which of the following is a scalar quantity?`,
    options: { a: "velocity", b: "force", c: "energy", d: "momentum" },
    answer: "c",
    type: "mcq_single",
  }),
  () => ({
    stem: `Explain why a person standing in a moving bus falls forward when the bus stops suddenly.`,
    options: null,
    answer: "",
    type: "subjective",
  }),
];

/** Wraps at 80 characters so every line fits on an A4 page at 11 pt. */
function wrap(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of line.split(" ")) {
    if (cur && (cur + " " + w).length > 80) {
      out.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

function makeDoc(docNo: number): Doc {
  const pages: string[][] = [];
  const questions: GtQuestion[] = [];
  const formulas: string[] = [];
  const header = `Practice Workbook ${docNo} - Mechanics and Electricity`;
  const chapter = int(1, 12);
  let page: string[] = [
    header,
    `CHAPTER ${chapter}`,
    pick(["Forces and Motion", "Work and Energy", "Electric Current"]),
  ];
  const flush = () => {
    page.push(String(pages.length + 1));
    pages.push(page.flatMap(wrap));
    page = [header];
  };
  for (let s = 1; s <= 2; s++) {
    page.push(
      `${chapter}.${s} ${pick(["Basic Relations", "Worked Ideas", "Key Results", "Useful Laws"])}`,
    );
    for (let k = 0; k < 3; k++) page.push(pick(PROSE));
    const f = pick(FORMULAS)();
    formulas.push(f);
    page.push(f);
    page.push(pick(PROSE));
  }
  flush();
  page.push(pick(["Exercises", "Practice Questions", "Problems"]));
  const n = int(6, 9);
  const inline = rnd() < 0.5;
  for (let q = 1; q <= n; q++) {
    const g = pick(QUESTIONS)();
    questions.push({ number: q, ...g });
    page.push(`${q}. ${g.stem}`);
    if (g.options) {
      const entries = Object.entries(g.options);
      if (inline) page.push(entries.map(([l, v]) => `(${l}) ${v}`).join(" "));
      else for (const [l, v] of entries) page.push(`(${l}) ${v}`);
    }
    if (page.length > 30) flush();
  }
  page.push("Answer Key");
  page.push(
    questions
      .filter((q) => q.answer)
      .map((q) => `${q.number}. ${q.options ? `(${q.answer})` : q.answer}`)
      .join(" "),
  );
  flush();
  return { pages, questions, formulas };
}

// ---------------------------------------------------------------- metrics
const normWs = (s: string) => s.replace(/\s+/g, " ").trim();
function levenshtein(a: string, b: string): number {
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}
const cer = (got: string, want: string) =>
  levenshtein(normWs(got), normWs(want)) / Math.max(1, normWs(want).length);
const simNorm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const similar = (a: string, b: string) => {
  const x = simNorm(a),
    y = simNorm(b);
  return 1 - levenshtein(x, y) / Math.max(1, x.length, y.length);
};

type Score = Record<string, number>;
function scoreManifest(doc: Doc, segs: readonly ManifestSegment[]): Score {
  const qs = segs.filter((s) => s.kind === "question");
  let found = 0,
    optsRight = 0,
    optsTotal = 0,
    ansRight = 0,
    ansTotal = 0,
    typeRight = 0;
  for (const gt of doc.questions) {
    const seg = qs.find(
      (s) =>
        Number(s.metadata.number) === gt.number &&
        similar(s.content.replace(/^\d+\.\s*/, "").replace(/\n/g, " "), gt.stem) >= 0.9,
    );
    if (!seg) continue;
    found++;
    if (gt.options) {
      optsTotal++;
      const o = seg.metadata.options as Record<string, string> | undefined;
      if (
        o &&
        Object.keys(gt.options).every(
          (k) =>
            o[k.toUpperCase()] !== undefined &&
            similar(o[k.toUpperCase()]!, gt.options![k]!) >= 0.9,
        )
      )
        optsRight++;
    }
    if (gt.answer) {
      ansTotal++;
      if (String(seg.metadata.answer ?? "").toLowerCase() === gt.answer.toLowerCase()) ansRight++;
    }
    const t = (seg.metadata.questionType as { type: string } | undefined)?.type;
    if (t === gt.type) typeRight++;
  }
  const spans = segs.flatMap((s) =>
    ((s.metadata.formulas as { text: string }[] | undefined) ?? []).map((f) => f.text),
  );
  const fFound = doc.formulas.filter((f) => spans.some((sp) => similar(sp, f) >= 0.85)).length;
  const fTrue = spans.filter((sp) => doc.formulas.some((f) => similar(sp, f) >= 0.85)).length;
  return {
    questions_gt: doc.questions.length,
    question_segments: qs.length,
    questions_found: found,
    mcq_gt: optsTotal,
    options_exact: optsRight,
    keyed_gt: ansTotal,
    answers_linked: ansRight,
    type_correct: typeRight,
    formulas_gt: doc.formulas.length,
    formulas_found: fFound,
    formula_spans: spans.length,
    formula_spans_true: fTrue,
  };
}
const add = (a: Score, b: Score) => {
  for (const [k, v] of Object.entries(b)) a[k] = (a[k] ?? 0) + v;
};

// ---------------------------------------------------------------- run
const dir = mkdtempSync(join(tmpdir(), "eie-extract-eval-"));
const totals: Record<string, Score> = { text_layer: {}, ocr_150dpi: {}, ocr_300dpi: {} };
const cers: Record<string, number[]> = { text_layer: [], ocr_150dpi: [], ocr_300dpi: [] };
const ocrConf: Record<string, number[]> = { ocr_150dpi: [], ocr_300dpi: [] };
try {
  for (let d = 1; d <= Number(values.docs); d++) {
    const doc = makeDoc(d);
    const pdf = join(dir, `doc${d}.pdf`);
    writeFileSync(pdf, buildPdf(doc.pages.map((lines) => ({ kind: "text" as const, lines }))));
    const runs: [string, string][] = [["text_layer", pdf]];
    for (const dpi of [150, 300]) {
      const prefix = join(dir, `doc${d}-${dpi}`);
      execFileSync("pdftoppm", ["-gray", "-r", String(dpi), pdf, prefix]);
      const imgs = doc.pages.map((_, i) => {
        const candidates = [
          `${prefix}-${i + 1}.pgm`,
          `${prefix}-${String(i + 1).padStart(2, "0")}.pgm`,
        ];
        const file = candidates.find((c) => {
          try {
            readFileSync(c);
            return true;
          } catch {
            return false;
          }
        })!;
        return { kind: "image" as const, ...parsePgm(readFileSync(file)) };
      });
      const scanned = join(dir, `doc${d}-scan${dpi}.pdf`);
      writeFileSync(scanned, buildPdf(imgs));
      runs.push([`ocr_${dpi}dpi`, scanned]);
    }
    for (const [label, path] of runs) {
      const raw = extractPdf(path);
      raw.pages.forEach((p, i) => {
        cers[label]!.push(cer(p.text, doc.pages[i]!.join("\n")));
        if (p.ocrConfidence !== undefined) ocrConf[label]?.push(p.ocrConfidence);
      });
      const m = buildManifest(
        SYNTHETIC_SOURCE,
        {
          fileName: "x.pdf",
          sha256: "0".repeat(64),
          sizeBytes: 1,
          mimeType: "application/pdf",
          pages: raw.pages.length,
        },
        raw,
      );
      add(totals[label]!, scoreManifest(doc, m.segments));
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r = (x: number) => Math.round(x * 10000) / 10000;
const out = Object.fromEntries(
  Object.entries(totals).map(([k, t]) => [
    k,
    {
      pages: cers[k]!.length,
      character_error_rate_mean: r(mean(cers[k]!)),
      character_error_rate_max: r(Math.max(...cers[k]!)),
      ...(ocrConf[k] ? { ocr_confidence_mean: r(mean(ocrConf[k]!)) } : {}),
      question_recall: r(t.questions_found! / t.questions_gt!),
      question_precision: r(t.questions_found! / Math.max(1, t.question_segments!)),
      options_exact_rate: r(t.options_exact! / Math.max(1, t.mcq_gt!)),
      answer_key_link_rate: r(t.answers_linked! / Math.max(1, t.keyed_gt!)),
      question_type_accuracy: r(t.type_correct! / Math.max(1, t.questions_found!)),
      formula_recall: r(t.formulas_found! / Math.max(1, t.formulas_gt!)),
      formula_precision: r(t.formula_spans_true! / Math.max(1, t.formula_spans!)),
      counts: t,
    },
  ]),
);
console.log(
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      seed: Number(values.seed),
      docs: Number(values.docs),
      note: "Generated single-column Helvetica documents; an upper bound, not real-book accuracy.",
      results: out,
    },
    null,
    2,
  ),
);
