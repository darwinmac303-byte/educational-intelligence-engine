import { NextResponse } from "next/server";
import { httpStatusFor } from "@/lib/result";
import { getNotesFile } from "@/server/study-notes";

/**
 * GET /api/v1/study-notes/{subject}/{slug}/file[?download=1] — one chapter's
 * notes PDF (or slug "review-appendix"), for a signed-in JEE student while
 * the study-notes preview is on. Inline by default; download=1 asks the
 * browser to save it. Private to the session: never in a shared cache.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/study-notes/[subject]/[slug]/file">,
) {
  const { subject, slug } = await ctx.params;
  const result = await getNotesFile(subject, slug);
  if (!result.ok)
    return NextResponse.json(
      { error: { code: result.error.code, message: result.error.message } },
      { status: httpStatusFor(result.error.code), headers: { "Cache-Control": "no-store" } },
    );
  const download = new URL(request.url).searchParams.get("download") === "1";
  const { bytes, filename } = result.value;
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      // Revalidated on every use: after sign-out the browser cache cannot serve it.
      "Cache-Control": "private, no-cache",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
