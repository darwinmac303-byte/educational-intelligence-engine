import { safeRedirectPath } from "@/lib/safe-redirect";

/** Where each kind of account lands after signing in. */
export const STAFF_HOME = "/owner";
export const STUDENT_HOME = "/dashboard";

/** The separate administrative interface (`/owner` and everything under it). */
export function isOwnerPath(path: string): boolean {
  return (
    path === STAFF_HOME || path.startsWith(`${STAFF_HOME}/`) || path.startsWith(`${STAFF_HOME}?`)
  );
}

/**
 * The page to open after sign-in. The role comes from the database
 * (public.my_access), never from the client; this only picks a destination,
 * and every page checks access again.
 *
 *   staff    → the requested /owner page, otherwise /owner
 *   student  → the requested page, except /owner, otherwise /dashboard
 */
export function postSignInPath(next: string | null | undefined, isStaff: boolean): string {
  const path = safeRedirectPath(next);
  if (isStaff) return isOwnerPath(path) ? path : STAFF_HOME;
  return isOwnerPath(path) ? STUDENT_HOME : path;
}
