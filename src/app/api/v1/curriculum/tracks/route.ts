import { listTrackSyllabi } from "@/server/curriculum";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/curriculum/tracks — every track with its syllabus versions and known gaps. */
export async function GET() {
  return jsonResult(await listTrackSyllabi(await createUserClient()), { cacheSeconds: 300 });
}
