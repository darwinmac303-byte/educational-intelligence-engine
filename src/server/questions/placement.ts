import {
  CLASSIFIER_RELEASE_GATE,
  classifyQuestion,
  CONCEPT_CARDS,
  type SyllabusIndex,
  type TrackCode,
} from "@/server/engine";

export type PlacementDecision =
  | { readonly kind: "store"; readonly topicCode: string; readonly score: number }
  | {
      readonly kind: "refuse";
      readonly message: string;
      readonly fields: Record<string, string>;
    };

const isTrackCode = (t: string): t is TrackCode => Object.hasOwn(CONCEPT_CARDS, t);

/**
 * What ingestion may do with topic "auto" for one track. Pure, so the release
 * gate is unit-tested: while `gateMet` is false the answer is never "store";
 * the classifier's best topic comes back as a suggestion for a person to
 * confirm (owner decision 2026-12-03). A track without concept cards is
 * refused outright rather than classified as another track (CLAUDE.md §5.4).
 */
export function decideAutoPlacement(
  index: SyllabusIndex,
  track: string,
  text: string,
  gateMet: boolean = CLASSIFIER_RELEASE_GATE.met,
): PlacementDecision {
  if (!isTrackCode(track)) {
    return {
      kind: "refuse",
      message: `The ${track} track has no classifier cards; name the topic.`,
      fields: { [`tracks.${track}`]: "no concept cards for this track" },
    };
  }
  const c = classifyQuestion(index, track, text);
  const best = c.candidates[0];
  // A chapter with a single topic row fixes the topic even without a lexical match.
  const chapterTopics = best
    ? index.docs.filter((d) => d.entry.chapterCode === best.chapterCode)
    : [];
  const bestTopic =
    best?.topicCode ??
    (chapterTopics.length === 1 ? (chapterTopics[0]?.entry.topicCode ?? null) : null);
  if (c.status !== "classified" || !best || !bestTopic) {
    return {
      kind: "refuse",
      message: `Could not place the question in the ${track} syllabus with confidence; name the topic.`,
      fields: {
        [`tracks.${track}`]:
          c.candidates
            .map((x) => x.topicCode)
            .filter(Boolean)
            .join(", ") || "no candidates",
      },
    };
  }
  if (!gateMet) {
    return {
      kind: "refuse",
      message: `Suggested ${track} topic: ${bestTopic}. Automatic placement is off until the classifier meets its release gate; confirm by naming the topic.`,
      fields: { [`tracks.${track}`]: `suggested: ${bestTopic}` },
    };
  }
  return { kind: "store", topicCode: bestTopic, score: best.score };
}
