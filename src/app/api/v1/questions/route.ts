import { NextResponse, type NextRequest } from "next/server";
import { err } from "@/lib/result";
import { jsonResult } from "@/server/http/json";
import { ingestQuestion } from "@/server/questions";
import { createUserClient } from "@/server/supabase/server";

/** POST /api/v1/questions — content admins add a draft question (verified and classified on intake). */
export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  if (body === null) return jsonResult(err("invalid_input", "Send the question as JSON."));
  const result = await ingestQuestion(await createUserClient(), body);
  if (result.ok)
    return NextResponse.json(
      { data: result.value },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  return jsonResult(result);
}
