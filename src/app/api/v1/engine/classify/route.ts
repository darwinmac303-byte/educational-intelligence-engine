import type { NextRequest } from "next/server";
import { z } from "zod";
import { err, ok } from "@/lib/result";
import { classify } from "@/server/engine";
import { jsonResult } from "@/server/http/json";
import { loadTrackIndex } from "@/server/questions";
import { createUserClient } from "@/server/supabase/server";

const bodySchema = z.object({
  track: z.enum(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]),
  text: z.string().trim().min(3).max(10000),
  subject: z
    .string()
    .regex(/^[a-z_]{2,40}$/)
    .optional(),
});

/** POST /api/v1/engine/classify — where a question sits in one track's current syllabus (or an abstention). */
export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonResult(err("invalid_input", "Send { track, text }."));
  const index = await loadTrackIndex(await createUserClient(), parsed.data.track);
  if (!index.ok) return jsonResult(index);
  return jsonResult(
    ok(classify(index.value.index, parsed.data.text, { subjectCode: parsed.data.subject })),
  );
}
