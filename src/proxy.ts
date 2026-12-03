import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteWrite } from "@/lib/same-origin";
import { updateSession } from "@/server/supabase/session-proxy";

export async function proxy(request: NextRequest) {
  const h = request.headers;
  if (isCrossSiteWrite(request.method, h.get("host"), h.get("origin"), h.get("referer"))) {
    return NextResponse.json(
      { error: { code: "forbidden", message: "Cross-site request refused." } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
