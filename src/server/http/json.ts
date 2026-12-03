import "server-only";
import { NextResponse } from "next/server";
import { httpStatusFor, type Result } from "@/lib/result";

/**
 * Maps a service Result to a JSON response (CLAUDE.md §7). Errors carry a
 * code and a user-safe message only; no SQL or stack traces.
 */
export function jsonResult<T>(
  result: Result<T>,
  init: { cacheSeconds?: number } = {},
): NextResponse {
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.error.code, message: result.error.message } },
      { status: httpStatusFor(result.error.code), headers: { "Cache-Control": "no-store" } },
    );
  }
  const cache = init.cacheSeconds
    ? // private: responses come from the caller's session and RLS, so they can
      // differ by role and must not sit in a shared cache.
      `private, max-age=${init.cacheSeconds}`
    : "no-store";
  return NextResponse.json({ data: result.value }, { headers: { "Cache-Control": cache } });
}
