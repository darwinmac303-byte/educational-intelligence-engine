import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { normalizeAnswer } from "./normalize";
import { saveAnswerSchema, startAttemptSchema, uuidSchema } from "./schemas";

type Mode = Database["public"]["Enums"]["attempt_mode"];
type Status = Database["public"]["Enums"]["attempt_status"];

export type Marking = {
  scheme: string;
  correct: number;
  incorrect: number;
  unanswered: number;
  official: boolean;
};

export type AttemptQuestionView = {
  readonly id: string;
  readonly position: number;
  readonly type: string;
  readonly stem: string;
  readonly options: readonly { label: string; body: string }[];
  readonly answerUnit: string | null;
  readonly marking: Marking;
  readonly response: {
    readonly selected: readonly string[];
    readonly text: string;
    readonly status: string;
    readonly isCorrect: boolean | null;
    readonly score: number | null;
    readonly locked: boolean;
  } | null;
  readonly review: { readonly key: Json; readonly explanation: string | null } | null;
};

export type AttemptView = {
  readonly id: string;
  readonly title: string;
  readonly trackCode: string;
  readonly mode: Mode;
  readonly status: Status;
  readonly startedAt: string;
  readonly deadlineAt: string | null;
  readonly serverNow: string;
  readonly questions: readonly AttemptQuestionView[];
  readonly result: {
    readonly score: number;
    readonly maxScore: number;
    readonly correct: number;
    readonly incorrect: number;
    readonly unanswered: number;
    readonly perSubject: Json;
  } | null;
};

/** Maps errors raised by the attempt functions (our own messages) to service errors. */
function fromDb(error: PostgrestError, event: string): Result<never> {
  if (error.code === "42501") return err("unauthenticated", "Sign in to continue.");
  if (error.code === "P0002") return err("not_found", error.message);
  if (error.code === "22023") return err("invalid_input", error.message);
  log("error", event, { code: error.code });
  return err("internal", "Something went wrong. Please try again.");
}

export async function startAttempt(
  client: UserClient,
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = startAttemptSchema.safeParse(raw);
  if (!parsed.success)
    return err("invalid_input", parsed.error.issues[0]?.message ?? "Invalid selection.");
  const v = parsed.data;
  const { data, error } = await client.rpc("start_attempt", {
    p_track: v.track,
    p_mode: v.mode,
    p_subject: v.subject,
    p_chapter: v.chapter,
    p_count: v.count,
    p_duration_minutes: v.mode === "exam" ? v.durationMinutes : undefined,
  });
  if (error) return fromDb(error, "attempts.start_failed");
  return ok({ id: data });
}

export async function getAttempt(client: UserClient, id: string): Promise<Result<AttemptView>> {
  if (!uuidSchema.safeParse(id).success) return err("not_found", "Attempt not found.");
  const { data: a, error } = await client
    .from("exam_attempts")
    .select(
      "id, title, mode, status, started_at, deadline_at, exam_tracks(code), attempt_results(score, max_score, correct, incorrect, unanswered, per_subject), attempt_questions(id, position, marking, answer_unit, questions(type, stem, question_options(label, body, sort_order)), attempt_responses(response, status, is_correct, score, locked))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return fromDb(error, "attempts.get_failed");
  if (!a) return err("not_found", "Attempt not found.");

  const reviewRows = await client.rpc("attempt_review", { p_attempt: id });
  if (reviewRows.error) return fromDb(reviewRows.error, "attempts.review_failed");
  const review = new Map(reviewRows.data.map((r) => [r.attempt_question_id, r]));

  const questions = [...a.attempt_questions]
    .sort((x, y) => x.position - y.position)
    .map((q): AttemptQuestionView => {
      const r = q.attempt_responses;
      const resp = (r?.response ?? {}) as { selected?: string[]; text?: string };
      const rv = review.get(q.id);
      return {
        id: q.id,
        position: q.position,
        type: q.questions?.type ?? "mcq_single",
        stem: q.questions?.stem ?? "",
        options: [...(q.questions?.question_options ?? [])]
          .sort((x, y) => x.sort_order - y.sort_order)
          .map((o) => ({ label: o.label, body: o.body })),
        answerUnit: q.answer_unit,
        marking: q.marking as Marking,
        response: r
          ? {
              selected: resp.selected ?? [],
              text: resp.text ?? "",
              status: r.status,
              isCorrect: r.is_correct,
              score: r.score,
              locked: r.locked,
            }
          : null,
        review: rv ? { key: rv.key, explanation: rv.explanation } : null,
      };
    });

  const res = a.attempt_results;
  return ok({
    id: a.id,
    title: a.title,
    trackCode: a.exam_tracks?.code ?? "",
    mode: a.mode,
    status: a.status,
    startedAt: a.started_at,
    deadlineAt: a.deadline_at,
    serverNow: new Date().toISOString(),
    questions,
    result: res
      ? {
          score: res.score,
          maxScore: res.max_score,
          correct: res.correct,
          incorrect: res.incorrect,
          unanswered: res.unanswered,
          perSubject: res.per_subject,
        }
      : null,
  });
}

export type SaveAnswerResult =
  | { saved: true; graded: false }
  | {
      saved: true;
      graded: true;
      isCorrect: boolean;
      score: number;
      key: Json;
      explanation: string | null;
    }
  | { saved: false; reason: string };

export async function saveAnswer(
  client: UserClient,
  attemptQuestionId: string,
  raw: unknown,
): Promise<Result<SaveAnswerResult>> {
  if (!uuidSchema.safeParse(attemptQuestionId).success)
    return err("not_found", "Question not found.");
  const parsed = saveAnswerSchema.safeParse(raw);
  if (!parsed.success) return err("invalid_input", "Invalid answer.");
  const v = parsed.data;

  const { data: aq, error: aqErr } = await client
    .from("attempt_questions")
    .select("answer_unit, questions(type)")
    .eq("id", attemptQuestionId)
    .maybeSingle();
  if (aqErr) return fromDb(aqErr, "attempts.save_lookup_failed");
  if (!aq?.questions) return err("not_found", "Question not found.");

  const n = normalizeAnswer(
    aq.questions.type,
    { selected: v.selected, text: v.text },
    aq.answer_unit,
  );
  if (!n.ok) return err("invalid_input", n.message, { answer: n.message });
  const answered = n.normalized !== null;
  const status = v.markedForReview
    ? answered
      ? "answered_marked"
      : "marked"
    : answered
      ? "answered"
      : "visited";

  const { data, error } = await client.rpc("save_response", {
    p_attempt_question: attemptQuestionId,
    p_response: { selected: v.selected ?? [], text: v.text ?? "" },
    p_normalized: (n.normalized ?? null) as Json,
    p_status: status,
    p_time_spent_ms: v.timeSpentMs,
    p_client_seq: v.clientSeq,
    p_answered_at: v.answeredAt,
  });
  if (error) return fromDb(error, "attempts.save_failed");
  const d = data as {
    saved: boolean;
    reason?: string;
    is_correct?: boolean;
    score?: number;
    key?: Json;
    explanation?: string | null;
  };
  if (!d.saved) return ok({ saved: false, reason: d.reason ?? "not saved" });
  if (d.is_correct === undefined) return ok({ saved: true, graded: false });
  return ok({
    saved: true,
    graded: true,
    isCorrect: d.is_correct,
    score: d.score ?? 0,
    key: d.key ?? null,
    explanation: d.explanation ?? null,
  });
}

export async function submitAttempt(
  client: UserClient,
  id: string,
): Promise<Result<{ id: string }>> {
  if (!uuidSchema.safeParse(id).success) return err("not_found", "Attempt not found.");
  const { error } = await client.rpc("submit_attempt", { p_attempt: id });
  if (error) return fromDb(error, "attempts.submit_failed");
  return ok({ id });
}

export type AttemptSummary = {
  id: string;
  title: string;
  trackCode: string;
  mode: Mode;
  status: Status;
  startedAt: string;
  score: number | null;
  maxScore: number | null;
};

export async function listAttempts(
  client: UserClient,
  limit = 20,
): Promise<Result<AttemptSummary[]>> {
  const { data, error } = await client
    .from("exam_attempts")
    .select(
      "id, title, mode, status, started_at, exam_tracks(code), attempt_results(score, max_score)",
    )
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) return fromDb(error, "attempts.list_failed");
  return ok(
    data.map((a) => ({
      id: a.id,
      title: a.title,
      trackCode: a.exam_tracks?.code ?? "",
      mode: a.mode,
      status: a.status,
      startedAt: a.started_at,
      score: a.attempt_results?.score ?? null,
      maxScore: a.attempt_results?.max_score ?? null,
    })),
  );
}
