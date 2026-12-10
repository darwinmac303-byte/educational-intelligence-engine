import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { getPublicEnv } from "@/lib/env";

/**
 * Paths that need a signed-in user: the student app and the owner console.
 * Everything else is public (home, login, curriculum browsing, previews).
 */
const PROTECTED_PREFIXES = [
  "/owner",
  "/dashboard",
  "/onboarding",
  "/learn",
  "/practice",
  "/revise",
  "/tests",
  "/attempts",
  "/history",
  "/progress",
  "/settings",
] as const;

/** True when the request carried a Supabase auth cookie (sb-<ref>-auth-token, possibly chunked). */
export function hadSessionCookie(names: readonly string[]): boolean {
  return names.some((n) => /^sb-[a-z0-9]+-auth-token(\.\d+)?$/i.test(n));
}

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Refreshes the Supabase session cookie on every request (ADR-003) and sends
 * signed-out visitors on protected paths to /login. Pages still check the
 * user themselves: this is a convenience redirect, not the security boundary
 * (RLS is).
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const env = getPublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims(): the call
  // refreshes an expired session and must see the cookies first.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && isProtectedPath(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    // A session cookie that no longer verifies means the session expired or
    // was ended (sign-out elsewhere, suspension): say so on the sign-in page.
    if (hadSessionCookie(request.cookies.getAll().map((c) => c.name))) {
      url.searchParams.set("reason", "expired");
    }
    const redirect = NextResponse.redirect(url);
    // Keep any cookie changes (a cleared, dead session) on the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}
