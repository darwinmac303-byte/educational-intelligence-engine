import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { studyNotesManifestSchema } from "./manifest";

// The committed chapter PDFs and their manifest (scripts/build-study-notes.ts):
// no missing chapters, no duplicate files, page ranges that cover every source
// page exactly once, and storage references that resolve to the right bytes.
const DIR = "content/study-notes/jee";
const manifest = studyNotesManifestSchema.parse(
  JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")),
);

describe("JEE short-notes manifest", () => {
  it("has the three subjects with the expected chapter counts", () => {
    expect(manifest.subjects.map((s) => [s.code, s.chapters.length])).toEqual([
      ["physics", 24],
      ["chemistry", 28],
      ["mathematics", 21],
    ]);
  });

  it("never claims a review the notes have not had", () => {
    expect(manifest.status.code).toBe("ai_draft_not_reviewed");
    expect(manifest.status.humanApprovals).toBeLessThan(manifest.status.requiredApprovals);
    expect(JSON.stringify(manifest)).not.toMatch(/"verified"|"approved"/i);
  });

  for (const s of manifest.subjects) {
    describe(s.name, () => {
      it("numbers chapters 1..n with unique ids, slugs and files", () => {
        expect(s.chapters.map((c) => c.number)).toEqual(s.chapters.map((_, i) => i + 1));
        expect(s.chapters.map((c) => c.order)).toEqual(s.chapters.map((_, i) => i + 1));
        for (const key of ["id", "slug", "file", "sha256"] as const)
          expect(new Set(s.chapters.map((c) => c[key])).size).toBe(s.chapters.length);
      });

      it("covers every source page exactly once (cover, contents, chapters, appendix)", () => {
        const used = new Array<number>(s.source.pages + 1).fill(0);
        used[s.source.prefacePages.cover]!++;
        used[s.source.prefacePages.contents]!++;
        for (const r of [...s.chapters.map((c) => c.sourcePages), s.appendix.sourcePages])
          for (let p = r.first; p <= r.last; p++) used[p]!++;
        expect(used.slice(1)).toEqual(new Array(s.source.pages).fill(1));
        // Each file is the cover page plus its source range.
        for (const c of s.chapters)
          expect(c.pages).toBe(c.sourcePages.last - c.sourcePages.first + 2);
        expect(s.appendix.pages).toBe(
          s.appendix.sourcePages.last - s.appendix.sourcePages.first + 2,
        );
      });

      it("resolves every storage reference to the recorded bytes", () => {
        for (const entry of [...s.chapters, s.appendix]) {
          const bytes = readFileSync(join(DIR, entry.file));
          expect(bytes.byteLength, entry.file).toBe(entry.bytes);
          expect(createHash("sha256").update(bytes).digest("hex"), entry.file).toBe(entry.sha256);
          expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
        }
      });

      it("has no stray files in the subject folder", () => {
        const listed = new Set([...s.chapters, s.appendix].map((e) => e.file));
        const onDisk = readdirSync(join(DIR, s.code)).map((f) => `${s.code}/${f}`);
        expect(onDisk.sort()).toEqual([...listed].sort());
      });
    });
  }
});
