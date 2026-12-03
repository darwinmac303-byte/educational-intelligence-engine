import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { getPublicEnv } from "@/lib/env";
import type { UserClient } from "./types";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * It acts as the current user (cookie session), so RLS applies to every
 * query. There is deliberately no service-role client yet: nothing in M1
 * needs to bypass RLS (ADR-004).
 */
export async function createUserClient(): Promise<UserClient> {
  // Read cookies first: it marks the route as dynamic, so env is never read
  // during static prerendering.
  const cookieStore = await cookies();
  const env = getPublicEnv();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies; the proxy refreshes the
          // session on the next request instead.
        }
      },
    },
  });
}
