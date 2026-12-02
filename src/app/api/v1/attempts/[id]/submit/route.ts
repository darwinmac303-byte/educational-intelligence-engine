import { submitAttempt } from "@/server/exams";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** POST /api/v1/attempts/:id/submit — grade and close the attempt. */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/attempts/[id]/submit">) {
  const { id } = await ctx.params;
  return jsonResult(await submitAttempt(await createUserClient(), id));
}
