import { listSubjects } from "@/server/curriculum";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/curriculum/subjects — shared subjects and the tracks that use each. */
export async function GET() {
  return jsonResult(await listSubjects(await createUserClient()), { cacheSeconds: 300 });
}
