/**
 * Syllabus classification: which chapter and topic of a track's syllabus a
 * question belongs to. Lexical BM25 over the official topic text, so it is
 * free, deterministic and explainable (it reports the matching terms).
 * It abstains rather than guess when the evidence is weak. Since classifier
 * v3 it has no query expansion (the concept lexicon was removed as
 * overfitted); concept knowledge lives in concepts/ and is combined with this
 * score in question-classifier.ts.
 */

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
  const query = [...new Set(tokenize(text))];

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

export type SubjectClassification = {
  readonly status: "classified" | "ambiguous" | "abstained";
  readonly candidates: readonly { readonly subjectCode: string; readonly score: number }[];
};

/**
 * Notation that only one subject uses. Words are left to BM25; these catch
 * what tokenising throws away (units after numbers, chemical formulas,
 * calculus notation).
 */
const SUBJECT_CUES: readonly { subject: string; pattern: RegExp }[] = [
  {
    subject: "physics",
    pattern: /\d\s*(?:m\/s2?|m s-?[12]|km\/h|N|J|kJ|W|kW|Hz|V|mV|A|mA|Ω|ohm|T|Pa|eV|MeV|dB|kg)\b/,
  },
  {
    subject: "chemistry",
    pattern:
      /\b(?=[A-Za-z]*\d)(?:[A-Z][a-z]?\d*){2,}\b|\bpH\b|\bmol(?:\s|\/|$)|\b\d+(?:\.\d+)?\s*M\b/,
  },
  {
    subject: "mathematics",
    pattern:
      /dy\/dx|d\/dx|∫|\blim\b|\b(?:sin|cos|tan|cot|sec|cosec)\s*(?:\^|\(|[a-zθ])|\bx\s*\^\s*\d|\bf\(x\)/,
  },
];

/**
 * Which subject a question belongs to, from the same index: the summed score
 * of its three best chapters, plus a bonus when subject-specific notation
 * appears. Abstains without evidence; ambiguous when the runner-up is close.
 */
export function classifySubject(index: SyllabusIndex, text: string): SubjectClassification {
  const perChapter = classify(index, text, { topK: Number.MAX_SAFE_INTEGER, minScore: 0 });
  const totals = new Map<string, number[]>();
  for (const c of perChapter.candidates) {
    const list = totals.get(c.subjectCode) ?? [];
    list.push(c.score);
    totals.set(c.subjectCode, list);
  }
  const subjects = new Set(index.docs.map((d) => d.entry.subjectCode));
  const scored = [...subjects].map((s) => {
    const top = (totals.get(s) ?? []).sort((a, b) => b - a).slice(0, 3);
    let score = top.reduce((x, y) => x + y, 0);
    for (const cue of SUBJECT_CUES) if (cue.subject === s && cue.pattern.test(text)) score += 4;
    return { subjectCode: s, score: Math.round(score * 1000) / 1000 };
  });
  scored.sort((a, b) => b.score - a.score);
  const [top, second] = scored;
  if (!top || top.score < 3) return { status: "abstained", candidates: scored };
  if (second && top.score < second.score * 1.25) return { status: "ambiguous", candidates: scored };
  return { status: "classified", candidates: scored };
}

/**
 * Subject first, then chapter within that subject. When the subject is not
 * clear, the chapter result can be at most "ambiguous".
 */
export function classifyHierarchical(
  index: SyllabusIndex,
  text: string,
  opts: ClassifyOptions = {},
): Classification & { readonly subject: SubjectClassification } {
  const subject = classifySubject(index, text);
  const best = subject.candidates[0];
  if (subject.status === "abstained" || !best) {
    return { ...classify(index, text, opts), status: "abstained", subject };
  }
  const within = classify(index, text, { ...opts, subjectCode: best.subjectCode });
  return {
    ...within,
    status:
      subject.status === "ambiguous" && within.status === "classified"
        ? "ambiguous"
        : within.status,
    subject,
  };
}
