import "server-only";
import { notFound } from "next/navigation";

/**
 * The Stage 0 previews exist in development only: a production build
 * serves them only when EIE_PREVIEWS=1 is set (for local checks with
 * `next start`). They use synthetic demo data and never touch the database.
 */
export function previewsEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.EIE_PREVIEWS === "1";
}

export function requirePreviews(): void {
  if (!previewsEnabled()) notFound();
}
