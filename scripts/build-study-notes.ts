/**
 * Splits the subject-wide JEE short-notes PDFs into one PDF per chapter and
 * writes the manifest the student site reads (content/study-notes/jee/).
 *
 *   node scripts/build-study-notes.ts <source-dir> [--check]
 *
 * <source-dir> holds the three subject PDFs named in SOURCES below (the
 * owner's latest drafts; they are read, never changed). Chapter boundaries
 * come from the documents themselves: every chapter starts on a new page
 * whose first line is "<n>. <title>" followed by the "Syllabus scope" box,
 * and the result is cross-checked against the contents page. Pages are
 * copied as they are (vector text, equations and tables untouched); each
 * chapter file starts with the subject's cover page so the AI-drafted /
 * not-human-reviewed status and the tag legend travel with every chapter.
 * The running page footer is cropped off (FOOTER_BAND_PT).
 * The review appendix becomes its own file.
 *
 * The script refuses to write anything unless every source page is
 * accounted for exactly once (cover, contents, chapters, appendix), the
 * chapter numbers run 1..n without gaps, and every chapter heading appears
 * in the contents. With --check it rebuilds in memory and fails if the
 * committed files or manifest differ.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  studyNotesManifestSchema,
  type StudyNotesManifest,
} from "../src/lib/study-notes/manifest.ts";

const OUT_DIR = "content/study-notes/jee";

const SOURCES = [
  {
    code: "physics",
    name: "Physics",
    file: "JEE_Physics_Short_Notes_FINAL_REVIEW_DRAFT_v2.pdf",
  },
  {
    code: "chemistry",
    name: "Chemistry",
    file: "JEE_Chemistry_Short_Notes_FINAL_REVIEW_DRAFT_v2.pdf",
  },
  {
    code: "mathematics",
    name: "Mathematics",
    file: "JEE_Maths_Short_Notes_FINAL_REVIEW_DRAFT_v2.pdf",
  },
] as const;

const SOURCE_VERSION = "Final Review Draft v2";
const SOURCE_DATE = "2026-12-11";
/**
 * The source pages carry a running footer ("FINAL REVIEW DRAFT v2 · AI-DRAFTED
 * STUDY AID · NOT YET HUMAN-REVIEWED · … Page n / N") in the bottom 23 pt of
 * the A4 page; the body never goes below 818 pt from the top. The owner asked
 * on 2026-12-11 to remove that line, so each output page's media and crop
 * boxes end 25 pt above the bottom edge. The page content is copied
 * unchanged; the footer band is simply outside the visible page. The status
 * stays on the cover page of every file and on every notes page of the site.
 */
const FOOTER_BAND_PT = 25;

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The text lines of each page, top to bottom (pdf.js text items grouped by baseline). */
async function pageLines(bytes: Uint8Array): Promise<string[][]> {
  const task = getDocument({ data: bytes.slice(), useSystemFonts: false });
  const doc = await task.promise;
  const pages: string[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; w: number; s: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || item.str.trim() === "") continue;
      const y = Math.round(item.transform[5] ?? 0);
      const key = [...rows.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
      const row = rows.get(key) ?? [];
      row.push({ x: item.transform[4] ?? 0, w: item.width, s: item.str });
      rows.set(key, row);
    }
    pages.push(
      [...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, row]) =>
          row
            .sort((a, b) => a.x - b.x)
            // Ligatures ("ff", "fi") arrive as separate items with no gap: join those without a space.
            .map((r, i, all) => {
              const prev = all[i - 1];
              return prev && r.x - (prev.x + prev.w) < 0.5 ? r.s : ` ${r.s}`;
            })
            .join("")
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter((l) => !/^FINAL REVIEW DRAFT v2 · AI-DRAFTED STUDY AID · NOT YET/.test(l)),
    );
  }
  await task.destroy();
  return pages;
}

type Detected = { number: number; title: string; advancedOnly: boolean; firstPage: number };

/** Chapter starts: a page that opens with "<n>. Title" and has "Syllabus scope" within its first lines. */
function detectChapters(pages: string[][]): { chapters: Detected[]; appendixPage: number } {
  const chapters: Detected[] = [];
  let appendixPage = -1;
  pages.forEach((lines, index) => {
    const top = lines.slice(0, 4);
    const scopeAt = top.findIndex((l) => l === "Syllabus scope");
    if (scopeAt < 1) return;
    const heading = top.slice(0, scopeAt).join(" ").replace(/\s+/g, " ").trim();
    if (/^Appendix: /.test(heading)) {
      appendixPage = index + 1;
      return;
    }
    const m = /^(\d+)\. (.+)$/.exec(heading);
    if (!m) return;
    const advancedOnly = / Adv only$/.test(m[2]!);
    chapters.push({
      number: Number(m[1]),
      title: m[2]!.replace(/ Adv only$/, "").trim(),
      advancedOnly,
      firstPage: index + 1,
    });
  });
  return { chapters, appendixPage };
}

function normalise(s: string) {
  return s.replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

async function buildSubject(sourceDir: string, src: (typeof SOURCES)[number]) {
  const bytes = new Uint8Array(readFileSync(join(sourceDir, src.file)));
  const lines = await pageLines(bytes);
  const total = lines.length;
  const { chapters, appendixPage } = detectChapters(lines);
  const problems: string[] = [];

  // Pages 1 and 2 are the cover (status, disclaimer, tag legend) and contents.
  if (!lines[0]?.some((l) => l.includes("NOT YET REVIEWED BY A")))
    problems.push("page 1 is not the cover with the review disclaimer");
  if (lines[1]?.[0] !== "Contents") problems.push("page 2 is not the contents page");
  if (appendixPage < 0) problems.push("no review appendix found");
  chapters.forEach((c, i) => {
    if (c.number !== i + 1) problems.push(`chapter numbers out of sequence at ${c.number}`);
  });
  if (chapters[0]?.firstPage !== 3) problems.push("chapter 1 does not start on page 3");

  // Every chapter title must appear in the contents page text.
  const contents = normalise((lines[1] ?? []).join(" "));
  for (const c of chapters) {
    const words = normalise(`${c.number}. ${c.title}`).split(" ");
    // Contents lines wrap in two columns, so check the words in order.
    let at = 0;
    for (const w of words) {
      const found = contents.indexOf(w, at);
      if (found < 0) {
        problems.push(`chapter ${c.number} "${c.title}" not in the contents`);
        break;
      }
      at = found + w.length;
    }
  }

  const ranges = chapters.map((c, i) => ({
    ...c,
    lastPage: (chapters[i + 1]?.firstPage ?? appendixPage) - 1,
  }));
  // Coverage: 1-2 preface, chapters, appendix..total; contiguous, no overlap.
  const seen = new Array<number>(total + 1).fill(0);
  [1, 2].forEach((p) => seen[p]!++);
  for (const r of ranges) for (let p = r.firstPage; p <= r.lastPage; p++) seen[p]!++;
  for (let p = appendixPage; p <= total; p++) seen[p]!++;
  for (let p = 1; p <= total; p++)
    if (seen[p] !== 1) problems.push(`source page ${p} is used ${seen[p]} times`);
  for (const r of ranges) {
    if (r.lastPage < r.firstPage) problems.push(`chapter ${r.number} has no pages`);
    // A chapter's pages must not contain the next chapter's heading.
    const next = ranges.find((x) => x.number === r.number + 1);
    if (next)
      for (let p = r.firstPage; p <= r.lastPage; p++)
        if (lines[p - 1]?.slice(0, 4).join(" ").startsWith(`${next.number}. `))
          problems.push(`chapter ${next.number} heading found inside chapter ${r.number}`);
  }
  if (problems.length) throw new Error(`${src.file}:\n  ${problems.join("\n  ")}`);

  const source = await PDFDocument.load(bytes);
  const label = `JEE ${src.name} Short Notes`;
  async function extract(title: string, pages: number[]) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(
      source,
      pages.map((p) => p - 1),
    );
    for (const page of copied) {
      const { width, height } = page.getMediaBox();
      page.setMediaBox(0, FOOTER_BAND_PT, width, height - FOOTER_BAND_PT);
      page.setCropBox(0, FOOTER_BAND_PT, width, height - FOOTER_BAND_PT);
      out.addPage(page);
    }
    out.setTitle(`${title} · AI-drafted, not human-reviewed`);
    out.setSubject(`${label} (${SOURCE_VERSION}). Not reviewed by a teacher or subject expert.`);
    out.setKeywords(["EIE", "JEE", src.name, "AI-drafted", "not human-reviewed"]);
    out.setProducer("EIE scripts/build-study-notes.ts (pdf-lib)");
    out.setCreator(label);
    // Fixed dates keep the output byte-for-byte reproducible.
    out.setCreationDate(new Date(`${SOURCE_DATE}T00:00:00Z`));
    out.setModificationDate(new Date(`${SOURCE_DATE}T00:00:00Z`));
    const data = await out.save({ useObjectStreams: true });
    return { data, pages: out.getPageCount() };
  }

  const files: { path: string; data: Uint8Array }[] = [];
  const chapterEntries = [];
  const slugs = new Set<string>();
  for (const r of ranges) {
    const slug = slugify(r.title);
    if (slugs.has(slug)) throw new Error(`${src.file}: duplicate chapter slug ${slug}`);
    slugs.add(slug);
    const pageList = [1];
    for (let p = r.firstPage; p <= r.lastPage; p++) pageList.push(p);
    const { data, pages } = await extract(`${label} · ${r.number}. ${r.title}`, pageList);
    const file = `${src.code}/${String(r.number).padStart(2, "0")}-${slug}.pdf`;
    files.push({ path: file, data });
    chapterEntries.push({
      id: `jee-${src.code}-${String(r.number).padStart(2, "0")}`,
      number: r.number,
      order: r.number,
      slug,
      title: r.title,
      scope: r.advancedOnly ? ("advanced_only" as const) : ("main_and_advanced" as const),
      sourcePages: { first: r.firstPage, last: r.lastPage },
      file,
      pages,
      bytes: data.byteLength,
      sha256: sha256(data),
    });
  }

  const appendixPages = [1];
  for (let p = appendixPage; p <= total; p++) appendixPages.push(p);
  const appendix = await extract(`${label} · Review appendix`, appendixPages);
  const appendixFile = `${src.code}/review-appendix.pdf`;
  files.push({ path: appendixFile, data: appendix.data });

  return {
    files,
    subject: {
      code: src.code,
      name: src.name,
      source: {
        file: src.file,
        version: SOURCE_VERSION,
        draftedOn: SOURCE_DATE,
        pages: total,
        bytes: bytes.byteLength,
        sha256: sha256(bytes),
        prefacePages: { cover: 1, contents: 2 },
      },
      chapters: chapterEntries,
      appendix: {
        title: "Topic-wise review appendix",
        sourcePages: { first: appendixPage, last: total },
        file: appendixFile,
        pages: appendix.pages,
        bytes: appendix.data.byteLength,
        sha256: sha256(appendix.data),
      },
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const sourceDir = args.find((a) => !a.startsWith("--"));
  if (!sourceDir) {
    console.error("usage: build-study-notes.ts <source-dir> [--check]");
    process.exit(2);
  }
  const built = [];
  for (const src of SOURCES) built.push(await buildSubject(sourceDir, src));

  const manifest: StudyNotesManifest = studyNotesManifestSchema.parse({
    schemaVersion: 1,
    collection: "jee-short-notes",
    title: "JEE short notes",
    tracks: ["JEE_MAIN", "JEE_ADV"],
    status: {
      code: "ai_draft_not_reviewed",
      humanApprovals: 0,
      requiredApprovals: 2,
      note: "AI-drafted study aid. Not reviewed by a teacher or subject expert; not approved, certified or validated. Topic tags (Adv only, Main only, Beyond syllabus, Check) were assigned by the AI against the JEE Main 2027 and JEE Advanced 2026 syllabus PDFs and have not been confirmed by a human.",
    },
    generator: "scripts/build-study-notes.ts",
    subjects: built.map((b) => b.subject),
  });
  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;

  if (check) {
    const diffs: string[] = [];
    const committed = readFileSync(join(OUT_DIR, "manifest.json"), "utf8");
    if (committed !== manifestJson) diffs.push("manifest.json");
    for (const b of built)
      for (const f of b.files) {
        const have = sha256(new Uint8Array(readFileSync(join(OUT_DIR, f.path))));
        if (have !== sha256(f.data)) diffs.push(f.path);
      }
    if (diffs.length) {
      console.error(`Out of date: ${diffs.join(", ")}`);
      process.exit(1);
    }
    console.log("study notes are up to date");
    return;
  }

  for (const s of SOURCES) rmSync(join(OUT_DIR, s.code), { recursive: true, force: true });
  for (const b of built)
    for (const f of b.files) {
      mkdirSync(join(OUT_DIR, f.path, ".."), { recursive: true });
      writeFileSync(join(OUT_DIR, f.path), f.data);
    }
  writeFileSync(join(OUT_DIR, "manifest.json"), manifestJson);
  for (const b of built) {
    const s = b.subject;
    console.log(
      `${s.name}: ${s.chapters.length} chapters, source ${s.source.pages} pages, appendix ${s.appendix.sourcePages.first}-${s.appendix.sourcePages.last}`,
    );
    for (const c of s.chapters)
      console.log(
        `  ${String(c.number).padStart(2)} ${c.title} — source pp ${c.sourcePages.first}-${c.sourcePages.last}, ${c.pages} pp, ${(c.bytes / 1024).toFixed(0)} KB${c.scope === "advanced_only" ? " [Adv only]" : ""}`,
      );
  }
  console.log(`files in ${OUT_DIR}:`, readdirSync(OUT_DIR).join(", "));
}

await main();
