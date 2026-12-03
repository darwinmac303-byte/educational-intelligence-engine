/**
 * Cross-site request check for state-changing requests (CSRF defence in
 * depth; the auth cookies are also SameSite=Lax). Server actions already get
 * Next.js's own origin check; route handlers do not, so the proxy applies
 * this to every unsafe method.
 *
 * A request is refused when it carries an Origin (or, failing that, a
 * Referer) whose host differs from the request's host. Requests with
 * neither header (curl, server-to-server) are allowed: they carry no
 * ambient browser credentials from another site.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isCrossSiteWrite(
  method: string,
  requestHost: string | null,
  origin: string | null,
  referer: string | null,
): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  const claimed = origin && origin !== "null" ? origin : referer;
  if (origin === "null") return true; // sandboxed iframes, data: URLs
  if (!claimed) return false;
  if (!requestHost) return true;
  try {
    return new URL(claimed).host.toLowerCase() !== requestHost.toLowerCase();
  } catch {
    return true;
  }
}
