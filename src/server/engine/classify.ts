/**
 * Syllabus classification: which chapter and topic of a track's syllabus a
 * question belongs to. Lexical BM25 over the official topic text, so it is
 * free, deterministic and explainable (it reports the matching terms).
 * It abstains rather than guess when the evidence is weak. An embedding
 * retriever can replace it behind the same interface once a model is
 * approved (docs/AI_ARCHITECTURE.md §2).
 */

import { expandQuery } from "./lexicon.ts";

export type SyllabusEntry = {
  readonly subjectCode: string;
  readonly chapterCode: string;
  readonly chapterName: string;
  readonly unitName: string;
  readonly topicCode: string | null;
  readonly topicText: string;
};

export type Classification = {
  readonly status: "classified" | "ambiguous" | "abstained";
  readonly candidates: readonly {
    readonly subjectCode: string;
    readonly chapterCode: string;
    readonly topicCode: string | null;
    readonly score: number;
    readonly matchedTerms: readonly string[];
  }[];
};

const STOPWORDS = new Set(
  (
    "a an and are as at be by for from has have in is it its of on or that the this to was were will with " +
    "which what when where who whose how find calculate determine value given if then than its their there " +
    "these those into such use using also can may one two three only per each its about between under over " +
    "show prove let ii iii iv unit chapter topics topic number write word answer give following correct " +
    "statement true false option options take"
  ).split(" "),
);

/** Very light stemmer: enough to match "forces"/"force", "reactions"/"reaction". */
export function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("es") && /(?:ss|sh|ch|x|z)es$/.test(word))
    return word.slice(0, -2);
  if (
    word.length > 3 &&
    word.endsWith("s") &&
    !word.endsWith("ss") &&
    !word.endsWith("us") &&
    !word.endsWith("is")
  )
    return word.slice(0, -1);
  return word;
}

/** Light stemming, then truncation to 7 characters ("projected"/"projectile" → "project"). */
export function normaliseTerm(word: string): string {
  return stem(word).slice(0, 7);
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map(normaliseTerm);
}

type Doc = { entry: SyllabusEntry; tf: Map<string, number>; length: number };

export type SyllabusIndex = {
  readonly docs: readonly Doc[];
  readonly df: ReadonlyMap<string, number>;
  readonly avgLength: number;
};

/** Builds the index once per syllabus version; chapter names count double. */
export function buildIndex(entries: readonly SyllabusEntry[]): SyllabusIndex {
  const docs: Doc[] = entries.map((entry) => {
    const terms = [
      ...tokenize(entry.topicText),
      ...tokenize(entry.chapterName),
      ...tokenize(entry.chapterName),
      ...tokenize(entry.unitName),
    ];
    const tf = new Map<string, number>();
    for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { entry, tf, length: terms.length };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLength = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  return { docs, df, avgLength };
}

export type ClassifyOptions = {
  readonly subjectCode?: string;
  readonly topK?: number;
  /** Minimum BM25 score to classify at all. */
  readonly minScore?: number;
  /** Required ratio of the best chapter's score to the runner-up's. */
  readonly minMargin?: number;
};

export function classify(
  index: SyllabusIndex,
  text: string,
  opts: ClassifyOptions = {},
): Classification {
  const k1 = 1.2;
  const b = 0.75;
  const n = index.docs.length;
  const query = [...new Set(tokenize(expandQuery(text)))];

  const scored = index.docs
    .filter((d) => !opts.subjectCode || d.entry.subjectCode === opts.subjectCode)
    .map((d) => {
      let score = 0;
      const matched: string[] = [];
      for (const q of query) {
        const f = d.tf.get(q);
        if (!f) continue;
        const df = index.df.get(q) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / index.avgLength));
        matched.push(q);
      }
      return { d, score, matched };
    })
    .filter((s) => s.score > 0);

  // Best topic per chapter.
  const bestPerChapter = new Map<string, (typeof scored)[number]>();
  for (const s of scored) {
    const prev = bestPerChapter.get(s.d.entry.chapterCode);
    if (!prev || s.score > prev.score) bestPerChapter.set(s.d.entry.chapterCode, s);
  }
  const ranked = [...bestPerChapter.values()].sort((a, c) => c.score - a.score);
  const candidates = ranked.slice(0, opts.topK ?? 3).map((s) => ({
    subjectCode: s.d.entry.subjectCode,
    chapterCode: s.d.entry.chapterCode,
    topicCode: s.d.entry.topicCode,
    score: Math.round(s.score * 1000) / 1000,
    matchedTerms: s.matched,
  }));

  const top = ranked[0];
  // One shared word is not evidence: require two distinct matching terms.
  if (!top || top.score < (opts.minScore ?? 3) || top.matched.length < 2) {
    return { status: "abstained", candidates };
  }
  const second = ranked[1];
  if (second && top.score < second.score * (opts.minMargin ?? 1.15))
    return { status: "ambiguous", candidates };
  return { status: "classified", candidates };
}
