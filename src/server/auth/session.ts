import "server-only";
import { err, ok, type Result } from "@/lib/result";
import type { UserClient } from "@/server/supabase/types";

export type SessionUser = {
  readonly id: string;
  readonly email: string | null;
};

/**
 * The verified signed-in user, or an `unauthenticated` error. Uses
 * getClaims(), which validates the JWT rather than trusting the cookie.
 */
export async function getSessionUser(client: UserClient): Promise<Result<SessionUser>> {
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return err("unauthenticated", "Please sign in.");
  return ok({ id: claims.sub, email: typeof claims.email === "string" ? claims.email : null });
}
