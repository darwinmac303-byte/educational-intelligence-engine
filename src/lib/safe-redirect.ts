const DEFAULT_PATH = "/dashboard";

/**
 * Returns a same-origin path to redirect to after sign-in, or the default.
 * Rejects absolute URLs, protocol-relative URLs (`//evil.example`),
 * backslash tricks and control characters, so a crafted `next` parameter
 * cannot turn the auth callback into an open redirect.
 */
export function safeRedirectPath(candidate: string | null | undefined): string {
  if (!candidate || candidate.length > 512) return DEFAULT_PATH;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return DEFAULT_PATH;
  if (/[\\\u0000-\u001f\u007f]/.test(candidate)) return DEFAULT_PATH;
  try {
    const url = new URL(candidate, "http://placeholder.invalid");
    if (url.origin !== "http://placeholder.invalid") return DEFAULT_PATH;
    // Dot segments normalise to a protocol-relative path ("/.//evil" -> "//evil").
    if (url.pathname.startsWith("//")) return DEFAULT_PATH;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_PATH;
  }
}
