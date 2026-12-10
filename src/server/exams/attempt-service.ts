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
  /** Where the item came from and its review state, for honest labels (never "verified"). */
  readonly origin: string | null;
  readonly workflowState: string | null;
  /** The item's subject, for the exam palette and the result table. */
  readonly subject: { readonly code: string; readonly name: string } | null;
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
    readonly timeSpentMs: number;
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
  readonly submittedAt: string | null;
  /** What the student chose when starting (subject and chapter codes). */
  readonly scope: AttemptScope;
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

export type AttemptScope = { readonly subject: string | null; readonly chapter: string | null };

function scopeOf(filters: Json): AttemptScope {
  const f = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
  const pick = (v: Json | undefined) => (typeof v === "string" ? v : null);
  return { subject: pick(f.subject), chapter: pick(f.chapter) };
}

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
      "id, title, mode, status, started_at, deadline_at, submitted_at, filters, exam_tracks(code), attempt_results(score, max_score, correct, incorrect, unanswered, per_subject), attempt_questions(id, position, marking, answer_unit, questions(type, stem, origin, workflow_state, question_options(label, body, sort_order), question_topics(is_primary, topics(chapters(subjects(code, name))))), attempt_responses(response, status, is_correct, score, locked, time_spent_ms))",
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
      const topics = [...(q.questions?.question_topics ?? [])].sort(
        (x, y) => Number(y.is_primary) - Number(x.is_primary),
      );
      const subject = topics[0]?.topics?.chapters?.subjects ?? null;
      return {
        id: q.id,
        position: q.position,
        type: q.questions?.type ?? "mcq_single",
        stem: q.questions?.stem ?? "",
        origin: q.questions?.origin ?? null,
        workflowState: q.questions?.workflow_state ?? null,
        subject: subject ? { code: subject.code, name: subject.name } : null,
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
              timeSpentMs: r.time_spent_ms,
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
    submittedAt: a.submitted_at,
    scope: scopeOf(a.filters),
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
  deadlineAt: string | null;
  submittedAt: string | null;
  scope: AttemptScope;
  questionCount: number;
  score: number | null;
  maxScore: number | null;
  correct: number | null;
  incorrect: number | null;
  unanswered: number | null;
};

export type AttemptListOptions = {
  readonly limit?: number;
  readonly track?: string;
  readonly status?: Status;
  readonly mode?: Mode;
};

const TRACK_CODES = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;

/** The caller's own attempts (RLS), newest first. */
export async function listAttempts(
  client: UserClient,
  options: AttemptListOptions | number = {},
): Promise<Result<AttemptSummary[]>> {
  const o = typeof options === "number" ? { limit: options } : options;
  const limit = Math.min(100, Math.max(1, o.limit ?? 20));
  let query = client
    .from("exam_attempts")
    .select(
      "id, title, mode, status, started_at, deadline_at, submitted_at, filters, exam_tracks!inner(code), attempt_results(score, max_score, correct, incorrect, unanswered), attempt_questions(count)",
    )
    .order("started_at", { ascending: false })
    .limit(limit);
  if (o.track !== undefined) {
    if (!(TRACK_CODES as readonly string[]).includes(o.track)) return ok([]);
    query = query.eq("exam_tracks.code", o.track);
  }
  if (o.status) query = query.eq("status", o.status);
  if (o.mode) query = query.eq("mode", o.mode);
  const { data, error } = await query;
  if (error) return fromDb(error, "attempts.list_failed");
  return ok(
    data.map((a) => ({
      id: a.id,
      title: a.title,
      trackCode: a.exam_tracks?.code ?? "",
      mode: a.mode,
      status: a.status,
      startedAt: a.started_at,
      deadlineAt: a.deadline_at,
      submittedAt: a.submitted_at,
      scope: scopeOf(a.filters),
      questionCount: a.attempt_questions[0]?.count ?? 0,
      score: a.attempt_results?.score ?? null,
      maxScore: a.attempt_results?.max_score ?? null,
      correct: a.attempt_results?.correct ?? null,
      incorrect: a.attempt_results?.incorrect ?? null,
      unanswered: a.attempt_results?.unanswered ?? null,
    })),
  );
}

export type MarkingSchemeView = {
  readonly code: string;
  readonly appliesTo: readonly string[];
  readonly correct: number;
  readonly incorrect: number;
  readonly unanswered: number;
};

/**
 * The official marking schemes loaded for a track. Timed tests need at
 * least one (start_attempt refuses otherwise), so an empty list means the
 * track has no timed tests yet.
 */
export async function getOfficialMarking(
  client: UserClient,
  track: string,
): Promise<Result<MarkingSchemeView[]>> {
  if (!(TRACK_CODES as readonly string[]).includes(track)) return ok([]);
  const { data, error } = await client
    .from("marking_schemes")
    .select("code, applies_to, correct, incorrect, unanswered, exam_tracks!inner(code)")
    .eq("is_official", true)
    .eq("exam_tracks.code", track)
    .order("code");
  if (error) return fromDb(error, "attempts.marking_failed");
  return ok(
    data.map((m) => ({
      code: m.code,
      appliesTo: m.applies_to,
      correct: Number(m.correct),
      incorrect: Number(m.incorrect),
      unanswered: Number(m.unanswered),
    })),
  );
}
