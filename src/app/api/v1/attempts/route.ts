import { NextResponse, type NextRequest } from "next/server";
import { listAttempts, startAttempt } from "@/server/exams";
import { jsonResult } from "@/server/http/json";
import { createUserClient } from "@/server/supabase/server";

/** GET /api/v1/attempts — the signed-in student's recent attempts. */
export async function GET() {
  return jsonResult(await listAttempts(await createUserClient()));
}

/** POST /api/v1/attempts — start a practice set or a timed exam. */
export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  const result = await startAttempt(await createUserClient(), body);
  if (result.ok)
    return NextResponse.json(
      { data: result.value },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  return jsonResult(result);
}
