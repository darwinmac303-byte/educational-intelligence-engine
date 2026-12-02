import type { NextRequest } from "next/server";
import { err } from "@/lib/result";
import { saveAnswer } from "@/server/exams";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** PUT /api/v1/attempt-questions/:id/response — save (and in practice, check) an answer. */
export async function PUT(
  request: NextRequest,
  ctx: RouteContext<"/api/v1/attempt-questions/[id]/response">,
) {
  const { id } = await ctx.params;
  const body: unknown = await request.json().catch(() => null);
  if (body === null) return jsonResult(err("invalid_input", "Send the answer as JSON."));
  return jsonResult(await saveAnswer(await createUserClient(), id, body));
}
