/**
 * Question classifier (classifier v3): where a question sits in ONE track's
 * current syllabus, or a reasoned abstention. It combines
 *
 *   1. concept evidence (concepts/features.ts): library concepts found in the
 *      question's words, notation and quantities;
 *   2. the track's concept cards (concepts/cards.ts): which chapter of this
 *      track teaches each concept, and which concepts it does not teach;
 *   3. lexical BM25 over the official syllabus text (classify.ts), with no
 *      query expansion, as a secondary signal.
 *
 * Order of decisions, each explainable:
 *   subject first, over all four subjects (so a mathematics question asked in
 *   the NEET track is recognised as mathematics, which NEET does not teach);
 *   then the chapter within that subject; then "is this concept taught in
 *   this track at all"; then confidence (absolute evidence and margin over
 *   the runner-up). Thresholds were set on development data only (the seed
 *   fixtures and the M7 held-out set); the blind sets are never used for that.
 */

import {
  classify,
  classifySubject,
  type Classification,
  type SubjectClassification,
  type SyllabusIndex,
} from "./classify.ts";
import { CONCEPT_CARDS, type TrackCode } from "./concepts/cards.ts";
import { extractConcepts, type ConceptEvidence } from "./concepts/features.ts";
import type { Subject } from "./concepts/library.ts";

export type AbstainReason =
  "no_evidence" | "subject_not_in_track" | "not_in_track" | "weak_evidence";

export type QuestionClassification = Classification & {
  readonly subject: SubjectClassification;
  /** Why the classifier abstained or hedged; absent when classified. */
  readonly reason?: AbstainReason | "close_runner_up" | "subject_unclear";
  /** The strongest concept evidence, for explanations and review. */
  readonly concepts: readonly ConceptEvidence[];
};

export type QuestionClassifyOptions = {
  /** Restrict to one subject (e.g. the source names it). */
  readonly subjectCode?: string;
  /**
   * Concept evidence from outside the text (EIE-02 v4: the concepts of the formulas a
   * verified solution used). Merged with the text evidence by concept id; absent, the
   * classifier behaves exactly as v3.
   */
  readonly extraEvidence?: readonly ConceptEvidence[];
};

/** Text evidence plus extra evidence, summed by concept id, strongest first. */
export function mergeEvidence(
  text: readonly ConceptEvidence[],
  extra: readonly ConceptEvidence[] = [],
): ConceptEvidence[] {
  if (extra.length === 0) return [...text];
  const by = new Map<string, ConceptEvidence>();
  for (const c of [...text, ...extra]) {
    const e = by.get(c.id);
    by.set(
      c.id,
      e ? { ...e, score: round(e.score + c.score), evidence: [...e.evidence, ...c.evidence] } : c,
    );
  }
  // Stable sort by score only, like extractConcepts, so tied text concepts keep v3's order.
  return [...by.values()].sort((a, b) => b.score - a.score);
}

/** Tuned on development data only (see file header). */
export const V3_PARAMS = {
  /** Weight of BM25 relative to concept evidence. */
  bm25Weight: 0.12,
  /** Minimum concept evidence for the concept-based subject decision. */
  subjectMinEvidence: 1,
  /** Top subject must beat the runner-up by this ratio to be "classified". */
  subjectMargin: 1.5,
  /** Minimum combined chapter score to place a question at all. */
  chapterMinScore: 1,
  /** Top chapter must beat the runner-up by this ratio to be "classified". */
  chapterMargin: 1.3,
  /** Evidence for not-taught concepts needed before abstaining on it. */
  notTaughtMinEvidence: 1,
} as const;

/**
 * Release gate (owner decision, 2026-12-03): the classifier is a suggestion
 * system until blind evaluation meets the approved targets. While `met` is
 * false, nothing may store a placement on the classifier's word alone; a
 * person confirms it by naming the topic. Changing `met` needs a blind run
 * on a human-reviewed set that meets every target, and the owner's approval.
 */
export const CLASSIFIER_RELEASE_GATE = {
  met: false,
  targets: {
    subjectTop1: 0.95,
    chapterTop1: 0.85,
    precisionWhenConfident: 0.95,
    coverage: 0.6,
    notTaughtPlacedMax: 0.05,
  },
  evidence: "docs/EVALUATION_REPORT.md §8 (blind v3 at 964540d: targets not met)",
} as const;

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Concept id → chapter codes teaching it in this track. */
function conceptChapters(track: TrackCode): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const [chapter, ids] of Object.entries(CONCEPT_CARDS[track])) {
    for (const id of ids) m.set(id, [...(m.get(id) ?? []), chapter]);
  }
  return m;
}
const CONCEPT_CHAPTERS: Readonly<Record<TrackCode, Map<string, string[]>>> = {
  CBSE: conceptChapters("CBSE"),
  JEE_MAIN: conceptChapters("JEE_MAIN"),
  JEE_ADV: conceptChapters("JEE_ADV"),
  NEET_UG: conceptChapters("NEET_UG"),
};

function subjectFromConcepts(
  concepts: readonly ConceptEvidence[],
): { subjectCode: string; score: number }[] {
  const totals = new Map<Subject, number>();
  for (const c of concepts) totals.set(c.subject, (totals.get(c.subject) ?? 0) + c.score);
  return [...totals.entries()]
    .map(([subjectCode, score]) => ({ subjectCode, score: round(score) }))
    .sort((a, b) => b.score - a.score);
}

export function classifyQuestion(
  index: SyllabusIndex,
  track: TrackCode,
  text: string,
  opts: QuestionClassifyOptions = {},
): QuestionClassification {
  const P = V3_PARAMS;
  const concepts = mergeEvidence(extractConcepts(text), opts.extraEvidence);
  const trackSubjects = new Set(index.docs.map((d) => d.entry.subjectCode));
  const hasCards = Object.keys(CONCEPT_CARDS[track]).length > 0;
  const top5 = concepts.slice(0, 5);

  // ---- Subject (step 4: subject-specific classification, track-independent).
  let subject: SubjectClassification;
  const bySubject = subjectFromConcepts(concepts);
  const [s1, s2] = bySubject;
  if (opts.subjectCode) {
    subject = { status: "classified", candidates: [{ subjectCode: opts.subjectCode, score: 0 }] };
  } else if (s1 && s1.score >= P.subjectMinEvidence) {
    const clear = !s2 || s1.score >= s2.score * P.subjectMargin;
    subject = { status: clear ? "classified" : "ambiguous", candidates: bySubject };
  } else {
    // No concept evidence: fall back to the lexical subject vote within the track.
    subject = classifySubject(index, text);
  }

  const topSubject = subject.candidates[0]?.subjectCode;
  if (opts.subjectCode && !trackSubjects.has(opts.subjectCode)) {
    return {
      status: "abstained",
      candidates: [],
      subject,
      reason: "subject_not_in_track",
      concepts: top5,
    };
  }
  if (!opts.subjectCode && subject.status === "abstained") {
    return { status: "abstained", candidates: [], subject, reason: "no_evidence", concepts: top5 };
  }
  if (
    !opts.subjectCode &&
    subject.status === "classified" &&
    topSubject &&
    !trackSubjects.has(topSubject)
  ) {
    return {
      status: "abstained",
      candidates: [],
      subject,
      reason: "subject_not_in_track",
      concepts: top5,
    };
  }

  // Subjects whose chapters compete: the clear subject, or the close top two.
  const subjects = new Set(
    (subject.status === "classified"
      ? subject.candidates.slice(0, 1)
      : subject.candidates.slice(0, 2)
    )
      .map((c) => c.subjectCode)
      .filter((s) => trackSubjects.has(s)),
  );
  if (subjects.size === 0) {
    return { status: "abstained", candidates: [], subject, reason: "no_evidence", concepts: top5 };
  }

  // ---- Chapter: concept cards + BM25 (step 2), no lexicon expansion (step 1).
  const lexical = classify(index, text, { topK: Number.MAX_SAFE_INTEGER, minScore: 0 });
  const bm = new Map(lexical.candidates.map((c) => [c.chapterCode, c]));
  const chapterSubject = new Map(index.docs.map((d) => [d.entry.chapterCode, d.entry.subjectCode]));
  const chapterOf = CONCEPT_CHAPTERS[track];

  const conceptScore = new Map<string, { score: number; ids: string[] }>();
  let notTaught = 0;
  const notTaughtIds: string[] = [];
  for (const c of concepts) {
    if (!subjects.has(c.subject)) continue;
    const chapters = chapterOf.get(c.id);
    if (!chapters || chapters.length === 0) {
      if (hasCards) {
        notTaught += c.score;
        notTaughtIds.push(c.id);
      }
      continue;
    }
    for (const ch of chapters) {
      const e = conceptScore.get(ch) ?? { score: 0, ids: [] };
      e.score += c.score / chapters.length;
      e.ids.push(c.id);
      conceptScore.set(ch, e);
    }
  }

  const chapters = [...new Set([...conceptScore.keys(), ...bm.keys()])].filter((ch) =>
    subjects.has(chapterSubject.get(ch) ?? ""),
  );
  const ranked = chapters
    .map((ch) => {
      const cs = conceptScore.get(ch);
      const lx = bm.get(ch);
      const total = (cs?.score ?? 0) + P.bm25Weight * (lx?.score ?? 0);
      return {
        subjectCode: chapterSubject.get(ch) ?? "",
        chapterCode: ch,
        topicCode: lx?.topicCode ?? null,
        score: round(total),
        conceptScore: cs?.score ?? 0,
        matchedTerms: [...(cs?.ids ?? []), ...(lx?.matchedTerms ?? [])],
      };
    })
    .sort((a, b) => b.score - a.score);

  const candidates = ranked.slice(0, 3).map((c) => ({
    subjectCode: c.subjectCode,
    chapterCode: c.chapterCode,
    topicCode: c.topicCode,
    score: c.score,
    matchedTerms: c.matchedTerms,
  }));
  const top = ranked[0];
  const second = ranked[1];

  // ---- Not taught in this track (step 5).
  if (hasCards && notTaught >= P.notTaughtMinEvidence && notTaught > (top?.conceptScore ?? 0)) {
    return {
      status: "abstained",
      candidates,
      subject,
      reason: "not_in_track",
      concepts: top5,
    };
  }

  // ---- Confidence.
  const lexicalTop = top ? bm.get(top.chapterCode) : undefined;
  const supported =
    !!top &&
    top.score >= P.chapterMinScore &&
    (top.conceptScore > 0 || (lexicalTop?.matchedTerms.length ?? 0) >= 2);
  if (!supported) {
    return { status: "abstained", candidates, subject, reason: "weak_evidence", concepts: top5 };
  }
  if (second && top.score < second.score * P.chapterMargin) {
    return { status: "ambiguous", candidates, subject, reason: "close_runner_up", concepts: top5 };
  }
  if (!opts.subjectCode && subject.status !== "classified") {
    return { status: "ambiguous", candidates, subject, reason: "subject_unclear", concepts: top5 };
  }
  return { status: "classified", candidates, subject, concepts: top5 };
}
