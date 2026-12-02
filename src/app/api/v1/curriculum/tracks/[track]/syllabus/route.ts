import type { NextRequest } from "next/server";
import { getTrackSyllabus } from "@/server/curriculum";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/**
 * GET /api/v1/curriculum/tracks/{TRACK}/syllabus[?version=CODE] — the track's
 * current (or named) syllabus as a class → subject → unit → chapter → topic tree.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/v1/curriculum/tracks/[track]/syllabus">,
) {
  const { track } = await ctx.params;
  const version = request.nextUrl.searchParams.get("version");
  return jsonResult(await getTrackSyllabus(await createUserClient(), track, version), {
    cacheSeconds: 300,
  });
}
