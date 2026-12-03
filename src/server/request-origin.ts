import "server-only";

/**
 * The site origin for building auth redirect URLs. Supabase only redirects to
 * URLs on its allow-list (supabase/config.jsonc), so a spoofed Host header
 * cannot send users to another site.
 */
export function originFromHeaders(headers: Headers): string {
  const origin = headers.get("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto =
    headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
