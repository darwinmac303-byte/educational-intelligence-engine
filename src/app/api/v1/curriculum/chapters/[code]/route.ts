import { getChapter } from "@/server/curriculum";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/curriculum/chapters/{code} — a chapter, its topics and every syllabus that maps it. */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/v1/curriculum/chapters/[code]">,
) {
  const { code } = await ctx.params;
  return jsonResult(await getChapter(await createUserClient(), code), { cacheSeconds: 300 });
}
