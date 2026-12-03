import "server-only";
import { err, ok, type Result } from "@/lib/result";
import {
  CLASSIFIER_RELEASE_GATE,
  classifyQuestion,
  CONCEPT_CARDS,
  type TrackCode,
} from "@/server/engine";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { prepareQuestion } from "./prepare";
import { questionInputSchema } from "./schemas";
import { loadTrackIndex } from "./syllabus-index";

export type IngestOrigin = "owner_authored" | "licensed" | "official_exam";

export type IngestResult = {
  readonly id: string;
  readonly code: string;
  readonly verification: string;
  readonly tracks: readonly {
    readonly track: string;
    readonly topicCode: string;
    readonly classifiedBy: "author" | "engine";
    readonly difficulty: number;
  }[];
};

/**
 * Validates, verifies, classifies and stores one question. AI-generated
 * content does not enter through here (it needs the review pipeline), and
 * nothing is published: new questions start as drafts.
 */
export async function ingestQuestion(
  client: UserClient,
  raw: unknown,
  origin: IngestOrigin = "owner_authored",
): Promise<Result<IngestResult>> {
  const parsed = questionInputSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join(".") || "_"] = issue.message;
    return err("invalid_input", "The question is not valid.", fields);
  }
  const prepared = prepareQuestion(parsed.data);
  if (!prepared.ok) {
    return err(
      "invalid_input",
      prepared.issues.map((i) => i.message).join(" "),
      Object.fromEntries(prepared.issues.map((i) => [i.code, i.message])),
    );
  }
  const q = prepared.value;

  const tracks: {
    track_id: string;
    topic_id: string;
    classified_by: string;
    score: number | null;
    difficulty: number;
  }[] = [];
  const summary: IngestResult["tracks"][number][] = [];
  for (const [track, topic] of Object.entries(q.input.tracks)) {
    const index = await loadTrackIndex(client, track);
    if (!index.ok) return index;
    let topicCode = topic;
    let score: number | null = null;
    let classifiedBy: "author" | "engine" = "author";
    if (topic === "auto") {
      const trackCode = (track in CONCEPT_CARDS ? track : "JEE_ADV") as TrackCode;
      const c = classifyQuestion(
        index.value.index,
        trackCode,
        `${q.input.stem} ${Object.values(q.input.options ?? {}).join(" ")}`,
      );
      const best = c.candidates[0];
      // A chapter with a single topic row fixes the topic even without a lexical match.
      const chapterTopics = best
        ? index.value.index.docs.filter((d) => d.entry.chapterCode === best.chapterCode)
        : [];
      const bestTopic =
        best?.topicCode ??
        (chapterTopics.length === 1 ? (chapterTopics[0]?.entry.topicCode ?? null) : null);
      if (c.status !== "classified" || !best || !bestTopic) {
        return err(
          "invalid_input",
          `Could not place the question in the ${track} syllabus with confidence; name the topic.`,
          {
            [`tracks.${track}`]:
              c.candidates
                .map((x) => x.topicCode)
                .filter(Boolean)
                .join(", ") || "no candidates",
          },
        );
      }
      // Suggestion only until the classifier meets its release gate
      // (owner decision 2026-12-03): a person confirms by naming the topic.
      if (!CLASSIFIER_RELEASE_GATE.met) {
        return err(
          "invalid_input",
          `Suggested ${track} topic: ${bestTopic}. Automatic placement is off until the classifier meets its release gate; confirm by naming the topic.`,
          { [`tracks.${track}`]: `suggested: ${bestTopic}` },
        );
      }
      topicCode = bestTopic;
      score = best.score;
      classifiedBy = "engine";
    }
    const topicId = index.value.topicIds.get(topicCode);
    if (!topicId) {
      return err("invalid_input", `Topic ${topicCode} is not in the current ${track} syllabus.`, {
        [`tracks.${track}`]: "unknown topic",
      });
    }
    const { data: trackRow } = await client
      .from("exam_tracks")
      .select("id")
      .eq("code", track)
      .maybeSingle();
    if (!trackRow) return err("invalid_input", `Unknown track ${track}.`);
    tracks.push({
      track_id: trackRow.id,
      topic_id: topicId,
      classified_by: classifiedBy,
      score,
      difficulty: q.difficulty.level,
    });
    summary.push({ track, topicCode, classifiedBy, difficulty: q.difficulty.level });
  }

  const payload = {
    code: q.input.code,
    type: q.input.type,
    stem: q.input.stem,
    origin,
    content_hash: q.contentHash,
    options: q.input.options ?? {},
    key: q.input.key,
    verification: q.verification,
    verification_detail: q.verificationDetail,
    explanation: q.input.explanation,
    ...(q.input.solution ? { solution: q.input.solution } : {}),
    tracks,
  };
  const { data, error } = await client.rpc("ingest_question", { payload });
  if (error) {
    if (error.code === "42501") return err("forbidden", "Only content admins can add questions.");
    if (error.code === "23505")
      return err("conflict", "A question with this code or identical content already exists.");
    log("error", "questions.ingest_failed", { code: error.code });
    return err("internal", "Could not save the question.");
  }
  return ok({ id: data, code: q.input.code, verification: q.verification, tracks: summary });
}
