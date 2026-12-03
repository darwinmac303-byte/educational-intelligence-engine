import type { NextRequest } from "next/server";
import { z } from "zod";
import { err, ok } from "@/lib/result";
import { getSessionUser } from "@/server/auth";
import { CLASSIFIER_RELEASE_GATE, classifyQuestion } from "@/server/engine";
import { jsonResult } from "@/server/http/json";
import { loadTrackIndex } from "@/server/questions";
import { createUserClient } from "@/server/supabase/server";

const bodySchema = z.object({
  track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]),
  text: z.string().trim().min(3).max(10000),
  subject: z
    .string()
    .regex(/^[a-z][a-z0-9_]{1,63}$/)
    .optional(),
});

/**
 * POST /api/v1/engine/classify — where a question sits in one track's current
 * syllabus (or a reasoned abstention, e.g. "not taught in this track").
 * Signed-in users only. Without a subject, the subject is chosen first and
 * reported. Classifier v3 (concept cards + BM25), docs/AI_ARCHITECTURE.md §2.
 * `advisory: true` while the classifier has not met its release gate: the
 * result is a suggestion for a person to confirm, never a placement.
 */
export async function POST(request: NextRequest) {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) return jsonResult(user);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonResult(err("invalid_input", "Send { track, text }."));
  const index = await loadTrackIndex(client, parsed.data.track);
  if (!index.ok) return jsonResult(index);
  const { text, subject } = parsed.data;
  const { track } = parsed.data;
  const result = classifyQuestion(
    index.value.index,
    track,
    text,
    subject ? { subjectCode: subject } : {},
  );
  return jsonResult(ok({ ...result, advisory: !CLASSIFIER_RELEASE_GATE.met }));
}
