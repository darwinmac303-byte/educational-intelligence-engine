import { getAttempt } from "@/server/exams";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/attempts/:id — questions, saved answers, and keys once allowed. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/attempts/[id]">) {
  const { id } = await ctx.params;
  return jsonResult(await getAttempt(await createUserClient(), id));
}
