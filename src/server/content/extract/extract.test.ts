import { describe, expect, it } from "vitest";
import { SYNTHETIC_PAGES } from "../testing/fixtures";
import { classifyQuestionType } from "./classify-segment";
import { extractFormulas, toEngineSyntax, toLatex } from "./formula";
import { normaliseText, rewriteScripts, stripRunningLines } from "./normalise";
import { detectStructure, parseAnswerKey, splitInlineOptions } from "./structure";
import { parseTesseractTsv } from "./tools";

describe("normalise", () => {
  it("keeps superscripts and subscripts as ^ and _ instead of flattening them", () => {
    expect(rewriteScripts("v² = u² + 2as")).toBe("v^2 = u^2 + 2as");
    expect(rewriteScripts("10⁻³ kg")).toBe("10^{-3} kg");
    expect(rewriteScripts("H₂SO₄")).toBe("H_2SO_4");
    expect(normaliseText("x² ﬁnal")).toBe("x^2 final");
  });
  it("joins words hyphenated across lines and drops zero-width characters", () => {
    expect(normaliseText("conser-\nvation of mo\u200bmentum")).toBe("conservation of momentum");
  });
  it("strips running headers and bare page numbers", () => {
    const pages = SYNTHETIC_PAGES.map((p) => p.join("\n"));
    const out = stripRunningLines(pages);
    for (const p of out) {
      expect(p).not.toContain("EIE Synthetic Module");
      expect(p.split("\n").some((l) => /^\d+$/.test(l))).toBe(false);
    }
    expect(out[0]).toContain("CHAPTER 3");
  });
});

describe("formulas", () => {
  it("converts linear Unicode math to LaTeX", () => {
    expect(toLatex("t = √(2h/g)")).toBe("t = \\sqrt{2h/g}");
    expect(toLatex("F = μ × N")).toBe("F = \\mu \\times N");
  });
  it("converts to engine syntax only when the engine can parse it", () => {
    expect(toEngineSyntax("√(2h/g)")).toBe("sqrt(2h/g)");
    expect(toEngineSyntax("u^2 + 2as")).toBe("u^2 + 2as");
    expect(toEngineSyntax("a + ) b")).toBeNull();
  });
  it("finds equations inside prose and marks the parseable ones checkable", () => {
    const spans = extractFormulas(
      normaliseText("the time to fall a height h from rest is t = √(2h/g)."),
    );
    expect(spans).toHaveLength(1);
    expect(spans[0]?.checkable).toBe(true);
    expect(spans[0]?.expressions).toEqual(["t", "sqrt(2h/g)"]);
  });
  it("keeps LaTeX already in the text", () => {
    expect(extractFormulas("energy $E = mc^2$ is conserved")[0]?.latex).toBe("E = mc^2");
  });
  it("does not treat ordinary sentences as formulas", () => {
    expect(extractFormulas("Which of the following quantities is a vector?")).toEqual([]);
  });
});

describe("structure", () => {
  const pages = stripRunningLines(SYNTHETIC_PAGES.map((p) => normaliseText(p.join("\n")))).map(
    (text, i) => ({ page: i + 1, text }),
  );
  const segs = detectStructure(pages);
  const questions = segs.filter((s) => s.kind === "question");

  it("finds the chapter with its title from the next line", () => {
    const ch = segs.find((s) => s.kind === "chapter_heading");
    expect(ch?.chapterLabel).toBe("Chapter 3 Motion in a Straight Line");
  });
  it("finds numbered sections and the exercise heading", () => {
    expect(segs.filter((s) => s.kind === "section_heading").map((s) => s.lines[0])).toEqual([
      "3.1 Uniform Acceleration",
      "3.2 Free Fall",
      "Exercises",
    ]);
  });
  it("finds the worked example and its solution", () => {
    const ex = questions.find((q) => q.metadata.worked);
    expect(ex?.metadata.label).toBe("Example 1");
    const sol = segs.find((s) => s.kind === "solution");
    expect(sol?.lines[0]).toContain("v = u + at");
  });
  it("finds exercise questions across pages, with inline and stacked options", () => {
    const ex = questions.filter((q) => !q.metadata.worked);
    expect(ex.map((q) => q.metadata.number)).toEqual(["1", "2", "3", "4"]);
    expect(ex[0]?.metadata.options).toEqual({ A: "1 s", B: "2 s", C: "3 s", D: "4 s" });
    expect(ex[1]?.metadata.options).toEqual({
      A: "speed",
      B: "distance",
      C: "displacement",
      D: "time",
    });
    expect(ex[3]?.pageStart).toBe(3);
  });
  it("applies the answer key to the chapter's questions", () => {
    const ex = questions.filter((q) => !q.metadata.worked);
    expect(ex.map((q) => q.metadata.answer)).toEqual(["B", "C", "24", undefined]);
  });
  it("parses answer key and option formats", () => {
    expect([...parseAnswerKey("1-b, 2-c 3) a,c 4. 12.5")]).toEqual([
      [1, "B"],
      [2, "C"],
      [3, "A,C"],
      [4, "12.5"],
    ]);
    expect(splitInlineOptions("(A) red (B) blue")).toEqual({ A: "red", B: "blue" });
    expect(splitInlineOptions("see (a) above")).toBeNull();
  });
});

describe("question type", () => {
  it("classifies from options, answer and wording", () => {
    expect(classifyQuestionType("x?", { A: "1", B: "2" }, "B").type).toBe("mcq_single");
    expect(classifyQuestionType("x?", { A: "1", B: "2" }, "A,B").type).toBe("mcq_multi");
    expect(classifyQuestionType("Assertion: ... Reason: ...", { A: "1", B: "2" }, "A").type).toBe(
      "assertion_reason",
    );
    expect(classifyQuestionType("Calculate the distance.", undefined, "24").type).toBe("integer");
    expect(classifyQuestionType("Calculate the distance.", undefined, "2.5").type).toBe(
      "numerical",
    );
    expect(classifyQuestionType("Prove that energy is conserved.", undefined, undefined).type).toBe(
      "subjective",
    );
  });
});

describe("tesseract TSV", () => {
  it("rebuilds lines and averages word confidence", () => {
    const tsv = [
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "5\t1\t1\t1\t1\t1\t0\t0\t1\t1\t90\tFree",
      "5\t1\t1\t1\t1\t2\t0\t0\t1\t1\t80\tfall",
      "5\t1\t1\t1\t2\t1\t0\t0\t1\t1\t70\tg",
    ].join("\n");
    expect(parseTesseractTsv(tsv)).toEqual({ text: "Free fall\ng", confidence: 80 });
  });
});
