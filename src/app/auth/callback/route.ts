import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { completeSignIn } from "@/server/auth";
import { postSignInDestination } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";

/** Google OAuth and email-confirmation links land here with a one-time code. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeRedirectPath(searchParams.get("next"));
  const client = await createUserClient();
  const result = await completeSignIn(client, searchParams.get("code"));
  if (!result.ok) {
    return NextResponse.redirect(new URL(`/login?error=link`, origin));
  }
  return NextResponse.redirect(new URL(await postSignInDestination(client, next), origin));
}
