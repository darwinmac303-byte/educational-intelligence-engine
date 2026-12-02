/**
 * Structure detection: chapters, sections, questions (with options),
 * worked solutions and answer keys, from normalised page text.
 *
 * Heuristic and explainable: every segment records which rule produced it
 * (`metadata.rule`). Publishers lay books out differently, so a source can
 * supply its table of contents (registry `chapters`) to anchor chapter
 * detection. Output is a suggestion for human review, never published
 * directly (docs/CONTENT_PIPELINE.md §2).
 */

export type SegmentKind =
  "chapter_heading" | "section_heading" | "text" | "question" | "solution" | "answer_key";

export type RawSegment = {
  kind: SegmentKind;
  lines: string[];
  pageStart: number;
  pageEnd: number;
  chapterLabel: string | null;
  sectionLabel: string | null;
  metadata: Record<string, unknown>;
};

export type TocEntry = { readonly number: string; readonly title: string };

const CHAPTER_RE = /^(?:chapter|unit)\s+([0-9]{1,2}|[ivxlc]{1,6})\b\s*[:.\-–]?\s*(.*)$/i;
const SECTION_RE = /^(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)\s+([A-Z][^.?!]{2,90})$/;
const EXERCISE_RE =
  /^(?:exercises?|questions?|problems?|practice(?:\s+questions)?|mcqs?|multiple choice questions|objective questions|exemplar problems?)\b/i;
const ANSWER_KEY_RE = /^(?:answer\s*key|answers?)\s*:?\s*$/i;
const NUMBERED_RE = /^(?:q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.)]\s+(.+)$/i;
const EXAMPLE_RE =
  /^(example|illustration|worked example|solved example)\s+(\d{1,3}(?:\.\d{1,3})?)\s*[:.]?\s*(.*)$/i;
const SOLUTION_RE = /^(?:solution|sol|ans(?:wer)?|explanation)\s*[:.]\s*(.*)$/i;
const OPTION_START_RE = /^\(?([a-dA-D1-4])[).]\s+(.+)$/;
const QUESTION_CUE =
  /\?|\b(find|calculate|determine|evaluate|show that|prove|what|which|how|why|explain|derive|compute|estimate|state|write|name|identify|choose|select)\b/i;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Splits "(a) 2 (b) 3 (c) 4 (d) 5" into options; null if it is not an option line. */
export function splitInlineOptions(line: string): Record<string, string> | null {
  const re = /\(([a-dA-D])\)\s*/g;
  const marks = [...line.matchAll(re)];
  if (marks.length < 2) return null;
  const first = marks[0];
  if (!first || first.index === undefined || line.slice(0, first.index).trim() !== "") return null;
  const out: Record<string, string> = {};
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = marks[i + 1]?.index ?? line.length;
    out[(m[1] ?? "").toUpperCase()] = line.slice(start, end).trim();
  });
  return out;
}

/** Parses answer-key lines such as "1. (b)  2. (c)" or "1-b, 2-c" or "3. 42". */
export function parseAnswerKey(text: string): Map<number, string> {
  const key = new Map<number, string>();
  const re = /(\d{1,3})\s*[.)\-:]\s*\(?([a-dA-D](?:\s*,\s*[a-dA-D])*|-?\d+(?:\.\d+)?)\)?/g;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    const a = (m[2] ?? "").replace(/\s+/g, "").toUpperCase();
    if (!key.has(n)) key.set(n, a);
  }
  return key;
}

type Page = { readonly page: number; readonly text: string };

export function detectStructure(
  pages: readonly Page[],
  toc: readonly TocEntry[] = [],
): RawSegment[] {
  const tocTitles = new Map(toc.map((t) => [norm(t.title), t]));
  const segments: RawSegment[] = [];
  let chapter: string | null = null;
  let section: string | null = null;
  let inExercise = false;
  let inAnswerKey = false;
  let current: RawSegment | null = null;
  let pendingChapterTitle = false;

  const flush = () => {
    if (current && current.lines.join("").trim()) segments.push(current);
    current = null;
  };
  const open = (
    kind: SegmentKind,
    page: number,
    first: string,
    metadata: Record<string, unknown>,
  ) => {
    flush();
    current = {
      kind,
      lines: first ? [first] : [],
      pageStart: page,
      pageEnd: page,
      chapterLabel: chapter,
      sectionLabel: section,
      metadata,
    };
  };

  for (const { page, text } of pages) {
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;

      // A chapter heading on its own line ("CHAPTER 5") may carry its title on the next line.
      if (pendingChapterTitle && current) {
        const seg = current as RawSegment;
        if (seg.kind === "chapter_heading" && line.length <= 120 && !NUMBERED_RE.test(line)) {
          seg.lines.push(line);
          chapter = `${chapter} ${line}`.trim();
          seg.chapterLabel = chapter;
          pendingChapterTitle = false;
          continue;
        }
      }
      pendingChapterTitle = false;

      const ch = CHAPTER_RE.exec(line);
      const tocHit = tocTitles.get(norm(line));
      if (ch || tocHit) {
        chapter = ch
          ? `Chapter ${ch[1]}${ch[2] ? ` ${ch[2].trim()}` : ""}`
          : `Chapter ${tocHit?.number} ${tocHit?.title}`;
        section = null;
        inExercise = false;
        inAnswerKey = false;
        open("chapter_heading", page, line, { rule: ch ? "chapter_pattern" : "table_of_contents" });
        (current as RawSegment | null)!.chapterLabel = chapter;
        pendingChapterTitle = !!ch && !ch[2]?.trim();
        continue;
      }

      if (ANSWER_KEY_RE.test(line)) {
        inAnswerKey = true;
        open("answer_key", page, "", { rule: "answer_key_heading" });
        continue;
      }
      if (EXERCISE_RE.test(line) && line.length <= 60) {
        inExercise = true;
        inAnswerKey = false;
        section = line;
        open("section_heading", page, line, { rule: "exercise_heading" });
        continue;
      }
      const sec = SECTION_RE.exec(line);
      if (sec && !inAnswerKey) {
        section = `${sec[1]} ${sec[2]}`;
        inExercise = false;
        open("section_heading", page, line, { rule: "numbered_section" });
        continue;
      }

      if (inAnswerKey && current) {
        const seg = current as RawSegment;
        seg.lines.push(line);
        seg.pageEnd = page;
        continue;
      }

      const ex = EXAMPLE_RE.exec(line);
      if (ex) {
        open("question", page, ex[3] ?? "", {
          rule: "worked_example",
          label: `${ex[1]} ${ex[2]}`,
          number: ex[2],
          worked: true,
        });
        continue;
      }

      const sol = SOLUTION_RE.exec(line);
      if (
        sol &&
        current &&
        ((current as RawSegment).kind === "question" || (current as RawSegment).kind === "solution")
      ) {
        const q = current as RawSegment;
        const forNumber = q.kind === "question" ? q.metadata.number : q.metadata.for;
        open("solution", page, sol[1] ?? "", { rule: "solution_marker", for: forNumber });
        continue;
      }

      const num = NUMBERED_RE.exec(line);
      if (num && (inExercise || QUESTION_CUE.test(num[2] ?? ""))) {
        open("question", page, num[2] ?? "", {
          rule: inExercise ? "numbered_in_exercise" : "numbered_with_cue",
          number: num[1],
        });
        continue;
      }

      if (
        current &&
        ((current as RawSegment).kind === "question" || (current as RawSegment).kind === "solution")
      ) {
        const seg = current as RawSegment;
        seg.lines.push(line);
        seg.pageEnd = page;
        continue;
      }
      if (!current || (current as RawSegment).kind !== "text") {
        open("text", page, line, { rule: "body_text" });
      } else {
        const seg = current as RawSegment;
        seg.lines.push(line);
        seg.pageEnd = page;
      }
    }
  }
  flush();
  return attachOptionsAndKeys(segments);
}

/** Pulls options out of question bodies and applies answer keys within each chapter. */
function attachOptionsAndKeys(segments: RawSegment[]): RawSegment[] {
  for (const s of segments) {
    if (s.kind !== "question") continue;
    const body: string[] = [];
    const options: Record<string, string> = {};
    let lastOption: string | null = null;
    for (const line of s.lines) {
      const inline = splitInlineOptions(line);
      if (inline) {
        Object.assign(options, inline);
        lastOption = Object.keys(inline).pop() ?? null;
        continue;
      }
      const opt = OPTION_START_RE.exec(line);
      if (opt && (Object.keys(options).length > 0 || /^\(?[aA1][).]/.test(line))) {
        const label = /[1-4]/.test(opt[1] ?? "")
          ? "ABCD"[Number(opt[1]) - 1]!
          : (opt[1] ?? "").toUpperCase();
        options[label] = opt[2] ?? "";
        lastOption = label;
        continue;
      }
      if (lastOption) options[lastOption] = `${options[lastOption]} ${line}`.trim();
      else body.push(line);
    }
    if (Object.keys(options).length >= 2) {
      s.lines = body;
      s.metadata.options = options;
    }
  }
  // Answer keys apply to the numbered questions of the same chapter.
  for (const k of segments.filter((s) => s.kind === "answer_key")) {
    const key = parseAnswerKey(k.lines.join("\n"));
    k.metadata.entries = key.size;
    for (const q of segments) {
      if (q.kind !== "question" || q.chapterLabel !== k.chapterLabel || q.metadata.worked) continue;
      const a = key.get(Number(q.metadata.number));
      if (a !== undefined) q.metadata.answer = a;
    }
  }
  // Solutions point back to the question they follow.
  for (let i = 1; i < segments.length; i++) {
    const s = segments[i]!;
    const prev = segments[i - 1]!;
    if (s.kind === "solution" && prev.kind === "question") prev.metadata.hasSolution = true;
  }
  return segments;
}
