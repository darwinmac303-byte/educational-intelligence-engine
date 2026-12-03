/**
 * Text clean-up after extraction. Math-aware: superscripts and subscripts are
 * rewritten as ^ and _ before Unicode compatibility normalisation, which
 * would otherwise turn "x²" into "x2" and silently change the meaning.
 */

const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁺": "+",
  "⁻": "-",
  "⁼": "=",
  "⁽": "(",
  "⁾": ")",
  ⁿ: "n",
  ⁱ: "i",
};
const SUBSCRIPTS: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "₊": "+",
  "₋": "-",
  "₌": "=",
  "₍": "(",
  "₎": ")",
};

function runReplace(text: string, table: Record<string, string>, marker: "^" | "_"): string {
  const chars = Object.keys(table).join("");
  const re = new RegExp(`[${chars}]+`, "gu");
  return text.replace(re, (run) => {
    const plain = [...run].map((c) => table[c] ?? c).join("");
    return plain.length === 1 ? `${marker}${plain}` : `${marker}{${plain}}`;
  });
}

/** "x²" → "x^2", "H₂O" → "H_2O", "10⁻³" → "10^{-3}". */
export function rewriteScripts(text: string): string {
  return runReplace(runReplace(text, SUPERSCRIPTS, "^"), SUBSCRIPTS, "_");
}

export function normaliseText(text: string): string {
  let t = rewriteScripts(text);
  t = t.normalize("NFKC");
  t = t
    .replace(/\r\n?/g, "\n")
    .replace(/[­​‌‍﻿]/g, "") // soft hyphen, zero-width
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/−/g, "−") // keep the minus sign distinct from a hyphen
    .replace(/[ \t ]+/g, " ");
  // Join words hyphenated across a line break: "conser-\nvation" → "conservation".
  t = t.replace(/([a-z])-\n([a-z])/g, "$1$2");
  return t
    .split("\n")
    .map((l) => l.trim())
    .join("\n");
}

const pageKey = (line: string) =>
  line.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Removes running headers and footers: lines that recur (ignoring numbers)
 * in the first or last two lines of at least half the pages, plus bare page
 * numbers. Needs at least three pages to judge.
 */
export function stripRunningLines(pages: readonly string[]): string[] {
  const split = pages.map((p) => p.split("\n"));
  const edgeLines = (lines: string[]) => {
    const nonEmpty = lines.map((l, i) => [l, i] as const).filter(([l]) => l.trim() !== "");
    return [...nonEmpty.slice(0, 2), ...nonEmpty.slice(-2)];
  };
  const counts = new Map<string, number>();
  if (pages.length >= 3) {
    for (const lines of split) {
      const seen = new Set(edgeLines(lines).map(([l]) => pageKey(l)));
      for (const k of seen) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length / 2));
  return split.map((lines) => {
    const drop = new Set<number>();
    for (const [l, i] of edgeLines(lines)) {
      const k = pageKey(l);
      if ((counts.get(k) ?? 0) >= threshold && k.length > 0) drop.add(i);
      if (/^(page\s*)?\d{1,4}$/i.test(l.trim())) drop.add(i);
    }
    return lines.filter((_, i) => !drop.has(i)).join("\n");
  });
}
