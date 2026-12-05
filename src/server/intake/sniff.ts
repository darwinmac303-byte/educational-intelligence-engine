/**
 * Decides a file's type from its bytes, never from its name or the browser's
 * claim. PDF: starts with "%PDF-". Text: valid UTF-8 with no NUL byte.
 * Markdown is text whose name ends in .md.
 */
export type IntakeMime = "application/pdf" | "text/plain" | "text/markdown";

export function sniffIntakeMime(bytes: Uint8Array, filename: string): IntakeMime | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 5));
  if (head === "%PDF-") return "application/pdf";
  if (bytes.includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return /\.md$/i.test(filename) ? "text/markdown" : "text/plain";
}

export const EXTENSION: Record<IntakeMime, "pdf" | "txt" | "md"> = {
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
};

/** Keeps the original name for display only: no path, no control characters. */
export function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // Control characters and bidi overrides out; cut by code point, not UTF-16 unit.
  const stripped = base.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  const clean = Array.from(stripped).slice(0, 255).join("");
  return clean || "unnamed";
}
