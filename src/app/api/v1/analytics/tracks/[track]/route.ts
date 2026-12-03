import { getTrackAnalysis } from "@/server/analytics";
import { getSessionUser } from "@/server/auth";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/analytics/tracks/:track — the student's own per-chapter evidence and weakness labels. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/analytics/tracks/[track]">) {
  const { track } = await ctx.params;
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) return jsonResult(user);
  return jsonResult(await getTrackAnalysis(client, track));
}
