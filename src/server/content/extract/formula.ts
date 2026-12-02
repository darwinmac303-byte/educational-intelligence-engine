import { parseExpression as parseExpr } from "../../engine/index.ts";

/**
 * Mathematical formula extraction from extracted text.
 *
 * PDF text layers and OCR give linear Unicode ("v² = u² + 2as", "√(2gh)").
 * This finds formula-like spans, converts them to LaTeX for rendering, and
 * to the engine's expression syntax where possible, so a formula that the
 * engine can parse is marked `checkable` (it can later be evaluated by the
 * verifier). Layout-heavy math (fractions drawn on two lines, matrices) is
 * not recoverable from a text layer; such spans are kept as text and flagged
 * for review. An image-to-LaTeX model would close that gap; none is
 * approved (docs/CONTENT_PIPELINE.md §6.4).
 */

export type FormulaSpan = {
  readonly text: string;
  readonly latex: string;
  /** Engine-syntax form of each side, when parseable. */
  readonly expressions: readonly string[];
  readonly checkable: boolean;
  readonly line: number;
};

const GREEK: Record<string, string> = {
  α: "alpha",
  β: "beta",
  γ: "gamma",
  δ: "delta",
  ε: "epsilon",
  θ: "theta",
  λ: "lambda",
  μ: "mu",
  ν: "nu",
  π: "pi",
  ρ: "rho",
  σ: "sigma",
  τ: "tau",
  φ: "phi",
  ω: "omega",
  Δ: "Delta",
  Σ: "Sigma",
  Ω: "Omega",
  Φ: "Phi",
};

const LATEX_SYMBOLS: Record<string, string> = {
  "×": "\\times ",
  "·": "\\cdot ",
  "÷": "\\div ",
  "−": "-",
  "±": "\\pm ",
  "≤": "\\leq ",
  "≥": "\\geq ",
  "≠": "\\neq ",
  "≈": "\\approx ",
  "∝": "\\propto ",
  "→": "\\rightarrow ",
  "⇌": "\\rightleftharpoons ",
  "∞": "\\infty ",
  "∫": "\\int ",
  "∑": "\\sum ",
  "∂": "\\partial ",
  "°": "^\\circ ",
};

const MATH_CHARS = /[=×÷·±≤≥≠≈∝√∫∑∂∞→⇌^_]|[αβγδεθλμνπρστφωΔΣΩΦ]/u;
// Words that make a line prose rather than a formula.
const PROSE = /\b(the|is|are|of|and|which|that|when|where|find|calculate|if)\b/gi;

/** Turns linear Unicode math into LaTeX. Input is already script-normalised (x^2, H_2). */
export function toLatex(text: string): string {
  let s = text;
  // √(…) and √x
  s = s.replace(/√\s*\(([^()]*)\)/g, "\\sqrt{$1}").replace(/√\s*([A-Za-z0-9.]+)/g, "\\sqrt{$1}");
  for (const [ch, name] of Object.entries(GREEK)) s = s.split(ch).join(`\\${name} `);
  for (const [ch, tex] of Object.entries(LATEX_SYMBOLS)) s = s.split(ch).join(tex);
  return s.replace(/\s+/g, " ").trim();
}

/** Turns linear Unicode math into the engine's expression syntax, or null. */
export function toEngineSyntax(side: string): string | null {
  let s = side.trim();
  if (!s) return null;
  s = s.replace(/√\s*\(([^()]*)\)/g, "sqrt($1)").replace(/√\s*([A-Za-z0-9.]+)/g, "sqrt($1)");
  for (const [ch, name] of Object.entries(GREEK)) s = s.split(ch).join(` ${name} `);
  s = s
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\^\{([^}]*)\}/g, "^($1)")
    .replace(/_\{?([A-Za-z0-9]+)\}?/g, "_$1");
  // Subscripted names (v_0) become plain identifiers (v_0 → v0) for the parser.
  s = s.replace(/([A-Za-z]+)_([A-Za-z0-9]+)/g, "$1$2");
  try {
    parseExpr(s);
    return s.replace(/\s+/g, " ").trim();
  } catch {
    return null;
  }
}

export function looksLikeFormula(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 200) return false;
  if (!MATH_CHARS.test(t)) return false;
  const words = t.match(/[A-Za-z]{3,}/g) ?? [];
  const prose = t.match(PROSE) ?? [];
  // Mostly symbols, or a short equation with at most a couple of words.
  return prose.length <= 1 && words.length <= 6;
}

/** Finds formula spans line by line; `$…$` LaTeX already in the text is kept as is. */
export function extractFormulas(text: string): FormulaSpan[] {
  const spans: FormulaSpan[] = [];
  text.split("\n").forEach((rawLine, line) => {
    for (const m of rawLine.matchAll(/\$([^$]+)\$/g)) {
      const body = m[1] ?? "";
      spans.push({ text: body, latex: body, expressions: [], checkable: false, line });
    }
    const plain = rawLine.replace(/\$[^$]+\$/g, " ");
    // Equations embedded in prose: take the shortest "lhs = rhs" run.
    const candidates = looksLikeFormula(plain)
      ? [plain.trim().replace(/\.+$/, "")]
      : [...plain.matchAll(/([^\s,;:]+(?:\s*[-+*/×÷·^]\s*[^\s,;:]+)*\s*=\s*[^,;:]+)/g)]
          .map((m) => (m[1] ?? "").trim().replace(/\.+$/, ""))
          .filter((c) => looksLikeFormula(c));
    for (const c of candidates) {
      const sides = c.split(/=|≈|≤|≥|≠/);
      const expressions = sides.map(toEngineSyntax);
      const checkable = sides.length >= 2 && expressions.every((e) => e !== null);
      spans.push({
        text: c,
        latex: toLatex(c),
        expressions: expressions.filter((e): e is string => e !== null),
        checkable,
        line,
      });
    }
  });
  return spans;
}
