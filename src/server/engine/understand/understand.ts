/**
 * EIE-01 deterministic understanding (P1-M2, ADR-030): reads a question's
 * format, the quantities given as data, and what is asked, from the text
 * alone. No model, no solving. Conventions: docs/phase1/EIE-01_ANNOTATION.md.
 *
 * Until its release gate is met (UNDERSTANDING_RELEASE_GATE), a parse is a
 * suggestion: nothing downstream may act on it without human confirmation.
 */
import { parseUnit, type Dimension } from "../units.ts";
import type { Quantity, Target } from "../qr/types.ts";
import type { QUESTION_FORMATS } from "../qr/types.ts";

export type Format = (typeof QUESTION_FORMATS)[number];
export type FormatConfidence = "certain" | "likely" | "unsure";

export type Understanding = {
  readonly format: {
    readonly type: Format;
    readonly confidence: FormatConfidence;
    readonly reason: string;
  };
  readonly quantities: Quantity[];
  readonly target: Target;
};

/** Provisional gate (docs/PHASE1_APPROVAL.md §2); met only on a human-reviewed blind set. */
export const UNDERSTANDING_RELEASE_GATE = {
  formatAccuracy: 0.98,
  quantityF1: 0.95,
  met: false,
} as const;

export const UNDERSTANDING_VERSION = "eie-01/4";

/** Longest stem EIE-01 reads; longer input is refused, not truncated. */
export const MAX_STEM_LENGTH = 8000;

export class UnderstandingInputError extends Error {
  override readonly name = "UnderstandingInputError";
}

function guardLength(text: string): void {
  if (text.length > MAX_STEM_LENGTH)
    throw new UnderstandingInputError(`stem longer than ${MAX_STEM_LENGTH} characters`);
}

/**
 * SI value and dimension of a quantity as EIE-01 writes it. Besides the
 * engine's unit syntax, EIE-01 uses two labels the unit parser does not
 * take: "degC" (an absolute Celsius reading, SI value in K = value +
 * 273.15; temperature differences are written in K) and "%" (scale 0.01).
 * Consumers of Quantity.unit must go through this function.
 */
export function toSI(
  value: number,
  unit: string,
): { readonly si: number; readonly dim: Dimension } | undefined {
  if (unit === "degC") return { si: value + 273.15, dim: [0, 0, 0, 0, 1, 0, 0] };
  if (unit === "%") return { si: value / 100, dim: [0, 0, 0, 0, 0, 0, 0] };
  try {
    const u = parseUnit(unit);
    return { si: value * u.scale, dim: u.dim };
  } catch {
    return undefined;
  }
}

// ------------------------------------------------------------------ format

const INLINE_OPTION = /(?:^|\s)\(\s*(?:[a-dA-D]|[1-4])\s*\)\s*\S/g;

function hasInlineOptions(stem: string): boolean {
  return (stem.match(INLINE_OPTION) ?? []).length >= 3;
}

export function detectFormat(
  stem: string,
  options?: Readonly<Record<string, string>>,
): Understanding["format"] {
  guardLength(stem);
  const text = stem.replace(/\s+/g, " ");
  const hasOptions = (options && Object.keys(options).length >= 2) || hasInlineOptions(stem);
  const f = (type: Format, confidence: FormatConfidence, reason: string) => ({
    type,
    confidence,
    reason,
  });

  if (/\bassertion\b/i.test(text) && /\breason\b/i.test(text))
    return f("assertion_reason", "certain", "assertion and reason");
  if (
    /\b(?:list|column)\s*[-–]?\s*(?:I|1)\b/i.test(text) &&
    /\b(?:list|column)\s*[-–]?\s*(?:II|2)\b/i.test(text)
  )
    return f("match_columns", "certain", "two lists or columns");
  if (
    /\bmatch the (?:following|entries|items|pairs)\b/i.test(text) &&
    !/\b(?:would|does|do|will|can|could|best|not)\s+match the\b/i.test(text)
  )
    return f("match_columns", "likely", "asks to match");
  if (hasOptions) {
    if (
      /\bone or more\b|\bmore than one\b|\bselect all\b|\ball (?:the )?correct\b|\bis\s*\/\s*are\b|\bis\s*\(\s*are\s*\)|\bare\s*\/\s*is\b|\bcorrect options?\s*\(s\)|\boption\(s\)|\bstatement\(s\)/i.test(
        text,
      )
    )
      return f("mcq_multi", "certain", "options; one or more correct");
    return f("mcq_single", "likely", "options; one answer");
  }
  // An integer answer, not a variable declared an integer ("n is any positive integer").
  // A declaration of the symbol that is asked for ("k is an integer. Find k.") still counts.
  const answerText = text.replace(
    /\b([a-z])\s+(?:can be|is|be|are)\s+(?:any\s+)?(?:an?\s+)?(?:positive|non-negative|natural|whole)?\s*(?:integers?|number)\b/g,
    (whole, sym: string) =>
      new RegExp(`\\b(?:find|determine|calculate)\\s+(?:the value of\\s+)?${sym}\\b`, "i").test(
        text,
      )
        ? whole
        : "",
  );
  if (/\b(?:nearest|non-negative|positive)?\s*integer\b|\bwhole number\b/i.test(answerText))
    return f("integer", "likely", "asks for an integer");
  if (
    /\b(?:prove|show that|derive|explain|describe|justify|define|distinguish|differentiate between|compare|state|draw|sketch|list|give (?:a |two |three )?reasons?|why|what is meant by|discuss|name)\b/i.test(
      text,
    ) &&
    !/\b(?:calculate|compute|find the value|find\s+[a-zθ]\b(?!\s*[a-z])|how (?:much|many|far|long)|determine the (?:value|magnitude))\b/i.test(
      text,
    )
  )
    return f("subjective", "likely", "descriptive verb, no numeric target");
  if (
    /\bin terms of\b|\b(?:expression|formula) for\b|\bsimplify\b|\bfactori[sz]e\b|\bantiderivative\b|\bindefinite integral\b|\b(?:find|obtain) (?:the )?(?:derivative|dy\s*\/\s*dx|d\/dx)\b|\bdifferentiate\b(?! between)|\bintegrate\b(?! from)/i.test(
      text,
    ) &&
    !/∫\s*_?\s*\d|\bfrom\s+-?\d+\s+to\s+-?\d+\b|\bat\s+x\s*=\s*-?\d/i.test(text)
  )
    return f("expression", "likely", "asks for an expression");
  return f("numerical", "unsure", "no options; numeric value assumed");
}

// ------------------------------------------------------------------ quantities

const SUPERSCRIPT: Record<string, string> = {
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
  "⁻": "-",
  "⁺": "+",
};
const fromSuperscript = (s: string) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (c) => SUPERSCRIPT[c] ?? c);

/** Unit words to engine symbols (plural and singular). */
const UNIT_WORDS: Record<string, string> = {
  metre: "m",
  metres: "m",
  meter: "m",
  meters: "m",
  centimetre: "cm",
  centimetres: "cm",
  centimeter: "cm",
  centimeters: "cm",
  millimetre: "mm",
  millimetres: "mm",
  kilometre: "km",
  kilometres: "km",
  kilometer: "km",
  kilometers: "km",
  second: "s",
  seconds: "s",
  sec: "s",
  minute: "min",
  minutes: "min",
  hour: "h",
  hours: "h",
  day: "day",
  days: "day",
  year: "yr",
  years: "yr",
  kilogram: "kg",
  kilograms: "kg",
  gram: "g",
  grams: "g",
  milligram: "mg",
  milligrams: "mg",
  mole: "mol",
  moles: "mol",
  litre: "L",
  litres: "L",
  liter: "L",
  liters: "L",
  millilitre: "mL",
  millilitres: "mL",
  newton: "N",
  newtons: "N",
  joule: "J",
  joules: "J",
  watt: "W",
  watts: "W",
  volt: "V",
  volts: "V",
  ampere: "A",
  amperes: "A",
  amp: "A",
  amps: "A",
  ohm: "ohm",
  ohms: "ohm",
  coulomb: "C",
  coulombs: "C",
  kelvin: "K",
  pascal: "Pa",
  pascals: "Pa",
  hertz: "Hz",
  tesla: "T",
  farad: "F",
  henry: "H",
  radian: "rad",
  radians: "rad",
  degree: "deg",
  degrees: "deg",
  atmosphere: "atm",
  atmospheres: "atm",
  calorie: "cal",
  calories: "cal",
};
/** Short tokens that are ordinary words more often than units after a number. */
const NOT_UNITS = new Set([
  "a",
  "an",
  "in",
  "at",
  "to",
  "is",
  "and",
  "or",
  "of",
  "on",
  "by",
  "as",
  "if",
  "it",
  "be",
  "the",
]);

const NUMBER = String.raw`[-−+]?(?:\d{1,2}(?:,\d{2})+,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[-−+]?\.\d+`;
const EXP = String.raw`(?:\s*(?:×|x|\*|·)\s*10\s*(?:\^\s*\(?\s*([-−+]?\d+)\s*\)?|([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+))|[eE]([-+]?\d+))?`;
const NUMBER_RE = new RegExp(`(${NUMBER})${EXP}`, "g");

type Candidate = { value: number; start: number; end: number };

function normaliseUnitText(u: string): string {
  return fromSuperscript(
    u
      .replace(/µ/g, "μ")
      .replace(/−/g, "-")
      .replace(/·/g, " ")
      .replace(/([A-Za-zΩμ])⁻/g, "$1^-")
      .replace(/([A-Za-zΩμ])([⁰¹²³⁴⁵⁶⁷⁸⁹])/g, "$1^$2"),
  )
    .replace(/\^-\^/g, "^-")
    .replace(/Ω/g, "ohm");
}

/** Longest run of words after a number that parses as a unit. */
function leadingUnit(
  after: string,
): { unit: string; length: number; dim: Dimension; scale: number } | null {
  const m = /^\s*/.exec(after);
  const lead = m ? m[0].length : 0;
  const rest = after.slice(lead);
  if (/^°\s*C\b/.test(rest)) {
    const len = /^°\s*C/.exec(rest)![0].length;
    return { unit: "degC", length: lead + len, dim: [0, 0, 0, 0, 1, 0, 0], scale: 1 };
  }
  if (rest.startsWith("℃"))
    return { unit: "degC", length: lead + 1, dim: [0, 0, 0, 0, 1, 0, 0], scale: 1 };
  // Fahrenheit is not supported: the number is not reported as a quantity.
  const fahrenheit = /^(?:°\s*F\b|℉)/.exec(rest);
  if (fahrenheit)
    return {
      unit: "degF",
      length: lead + fahrenheit[0].length,
      dim: [0, 0, 0, 0, 1, 0, 0],
      scale: 1,
    };
  if (rest.startsWith("°"))
    return { unit: "deg", length: lead + 1, dim: [0, 0, 0, 0, 0, 0, 0], scale: Math.PI / 180 };
  if (rest.startsWith("%"))
    return { unit: "%", length: lead + 1, dim: [0, 0, 0, 0, 0, 0, 0], scale: 0.01 };
  // Contiguous words from the start, separated only by spaces (not newlines).
  const words: { text: string; end: number }[] = [];
  const wordRe = /([A-Za-zΩμµÅ°][A-Za-z0-9ΩμµÅ/·^⁻⁰¹²³⁴⁵⁶⁷⁸⁹()*\-−]*)([ \t]*)/y;
  let pos = 0;
  while (words.length < 4) {
    wordRe.lastIndex = pos;
    const w = wordRe.exec(rest);
    if (!w) break;
    // Trailing punctuation and an unmatched ")" end the word.
    let text = w[1]!.replace(/[.,;:]+$/, "");
    const sofar = words.map((x) => x.text).join(" ");
    const opens = () => ((sofar + text).match(/\(/g) ?? []).length;
    const closes = () => ((sofar + text).match(/\)/g) ?? []).length;
    while (text.endsWith(")") && opens() < closes()) text = text.slice(0, -1);
    words.push({ text, end: pos + text.length });
    if (text.length < w[1]!.length) break;
    pos += w[0].length;
    if (!w[2]) break;
  }
  for (let n = words.length; n >= 1; n--) {
    const parts = words.slice(0, n).map((w) => w.text);
    if (n === 1 && NOT_UNITS.has(parts[0]!)) return null;
    if (n > 1 && parts.some((p) => NOT_UNITS.has(p.toLowerCase()))) continue;
    if (parts.some((p) => UNIT_WORDS[p.toLowerCase()] === undefined && /^[a-z]{4,}$/.test(p)))
      continue;
    // "°C" inside a compound unit (J g⁻¹ °C⁻¹) is a temperature interval: K.
    const mapped = parts.map((p) => UNIT_WORDS[p.toLowerCase()] ?? p.replace(/^°\s*C/, "K"));
    // "m s-1", "J kg-1 K-1": a trailing "-digit" is an exponent only inside a
    // compound unit, so labels like "V-1" stay labels.
    const joined =
      n > 1 ? mapped.join(" ").replace(/([A-Za-zΩμ])-(\d)/g, "$1^-$2") : mapped.join(" ");
    const candidate = normaliseUnitText(joined);
    if (!candidate || NOT_UNITS.has(candidate)) continue;
    try {
      const u = parseUnit(candidate);
      return {
        unit: candidate.replace(/\s+/g, "*"),
        length: lead + words[n - 1]!.end,
        dim: u.dim,
        scale: u.scale,
      };
    } catch {
      // not a unit
    }
  }
  return null;
}

/** Spans of mathematical expressions or equations that are the object of a question. */
function expressionSpans(stem: string): [number, number][] {
  const spans: [number, number][] = [];
  const re = /[A-Za-z0-9.()^+\-−*/=<>≤≥√|πθ ]{3,}/g;
  for (const m of stem.matchAll(re)) {
    const s = m[0];
    const mathy =
      /[a-zθπ)]\s*\^|\d\s*[a-zθ](?![a-z])|[a-zθ)]\s*[+\-−*/]\s*\d|\d\s*[+\-−*/]\s*[a-zθ(]|\b(?:sin|cos|tan|log|ln|sqrt|lim)\s*\(?|\b[a-z]\s*\(\s*[a-z]\s*\)|[+\-−*/^]\s*\d+\s*=|=\s*0\b/.test(
        s,
      );
    if (mathy) spans.push([m.index!, m.index! + s.length]);
  }
  return spans;
}

/** Assignment "<symbol> = <number>" just before a number; returns the symbol. */
function assignedSymbol(stem: string, start: number): string | undefined {
  const before = stem.slice(Math.max(0, start - 24), start);
  const m =
    /(?:^|[\s(,;:])([A-Za-zθλμνρσωΔα-ω][A-Za-z0-9_]{0,3}|[A-Za-z]_\{?[A-Za-z0-9]+\}?)\s*=\s*$/.exec(
      before,
    );
  return m?.[1];
}

function roleOf(stem: string, start: number): string | undefined {
  const before = stem.slice(Math.max(0, start - 60), start);
  const m =
    /([a-z][a-z -]{2,40}?)\s+(?:of|is|was|equal to|=)\s*(?:about\s+|approximately\s+)?$/i.exec(
      before,
    );
  if (!m) return undefined;
  const words = m[1]!
    .trim()
    .split(/\s+/)
    .filter((w) => !/^(?:a|an|the|its|his|her|their|with|has|having)$/i.test(w));
  const role = words.slice(-3).join(" ");
  return role.length >= 3 ? role.toLowerCase() : undefined;
}

function isExcludedContext(
  stem: string,
  c: Candidate,
  unit: string | null,
  spans: [number, number][],
): boolean {
  const before = stem.slice(Math.max(0, c.start - 12), c.start);
  const after = stem.slice(c.end, c.end + 6);
  const prev = stem[c.start - 1] ?? " ";
  // Chemical formulas, subscripts, names with locants (H2SO4, C-14, 2-methyl).
  if (/[A-Za-z)\]]/.test(prev)) return true;
  if (/^[A-Za-z]/.test(stem.slice(c.end)) && !unit) return true;
  if (/^-[a-z]/.test(after)) return true;
  if (/[A-Z][a-z]?-$/.test(before)) return true;
  // Exponents and indices, and answer templates "x × 10⁻³".
  if (/\^\s*\(?$/.test(before)) return true;
  if (/^[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(stem.slice(c.end))) return true;
  if (/[A-Za-z]\s*[×*·]\s*$/.test(before)) return true;
  // Labels: (1), 1., Class 11, Statement II, List-I, option numbers, years.
  if (/\(\s*$/.test(before) && /^\s*\)/.test(after) && !unit) return true;
  if (
    /\b(?:class|statement|list|column|question|q\.?|figure|fig\.?|table|part|section|option|chapter|unit|step)\s*[-–]?\s*$/i.test(
      before,
    )
  )
    return true;
  if (!unit && /^(?:1[89]|20)\d\d$/.test(stem.slice(c.start, c.end))) return true;
  if (!unit && /^\s*(?:st|nd|rd|th)\b/.test(after)) return true;
  // Inside an expression that is the object of the question, unless it is a
  // unit-bearing quantity or an assignment "x = 2".
  if (!unit && spans.some(([a, b]) => c.start >= a && c.end <= b) && !assignedSymbol(stem, c.start))
    return true;
  return false;
}

function parseValue(m: RegExpMatchArray): number {
  const mantissa = Number(m[1]!.replace(/−/g, "-").replace(/,/g, ""));
  const exp = m[2] ?? (m[3] ? fromSuperscript(m[3]) : undefined) ?? m[4];
  return exp === undefined ? mantissa : mantissa * 10 ** Number(exp.replace(/−/g, "-"));
}

/** Strip the options and target-unit phrases ("in metres", "(in J)") before reading quantities. */
function targetUnitPhrases(stem: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of stem.matchAll(/\(\s*in\s+[^)]{1,30}\)/g))
    out.push([m.index!, m.index! + m[0].length]);
  for (const m of stem.matchAll(
    /\bin\s+(?:units?\s+of\s+)?([A-Za-zΩμ°%][A-Za-z0-9Ω°%/^·⁻¹²³\- ]{0,25}?)(?=\s*(?:[.?,;)]|$))/g,
  ))
    if (unitFromWords(m[1]!) !== undefined) out.push([m.index!, m.index! + m[0].length]);
  return out;
}

/** "metres", "kJ/mol", "m s^-1" → engine unit text, or undefined if not a unit. */
function unitFromWords(words: string): string | undefined {
  const mapped = words
    .trim()
    .split(/\s+/)
    .map((w) => UNIT_WORDS[w.toLowerCase()] ?? w)
    .join(" ");
  const normalised = normaliseUnitText(mapped);
  if (normalised === "%") return "%";
  if (normalised === "°C" || normalised === "degC") return "degC";
  if (!normalised || NOT_UNITS.has(normalised)) return undefined;
  try {
    parseUnit(normalised);
    return normalised.replace(/\s+/g, "*");
  } catch {
    return undefined;
  }
}

/** "72 beats per minute": a count per time unit. */
function perUnit(
  after: string,
): { unit: string; length: number; dim: Dimension; scale: number } | null {
  const m = /^\s*(?:[a-z]+\s+)?per\s+(second|minute|hour|day|year|annum)\b/.exec(after);
  if (!m) return null;
  if (m[1] === "annum") return null; // "per annum" with a % rate: the % carries it
  const sym = UNIT_WORDS[m[1]!] ?? m[1]!;
  const scale = { s: 1, min: 60, h: 3600, day: 86400, yr: 3.15576e7 }[sym] ?? 1;
  return { unit: `1/${sym}`, length: m[0].length, dim: [0, 0, -1, 0, 0, 0, 0], scale: 1 / scale };
}

/** "+2.5 D" for a lens power: dioptre, m^-1. Only where the stem is about lenses. */
function dioptre(
  stem: string,
  after: string,
): { unit: string; length: number; dim: Dimension; scale: number } | null {
  const m = /^\s*(?:D|dioptres?|diopters?)\b/.exec(after);
  if (!m || !/\b(?:lens|power|dioptre|diopter|spectacles?)\b/i.test(stem)) return null;
  return { unit: "m^-1", length: m[0].length, dim: [-1, 0, 0, 0, 0, 0, 0], scale: 1 };
}

export function extractQuantities(stem: string): Quantity[] {
  guardLength(stem);
  const spans = expressionSpans(stem);
  const unitPhrases = targetUnitPhrases(stem);
  const out: Quantity[] = [];
  for (const m of stem.matchAll(NUMBER_RE)) {
    let start = m.index!;
    let end = start + m[0].length;
    let value: number;
    try {
      value = parseValue(m);
    } catch {
      continue;
    }
    if (!Number.isFinite(value)) continue;
    // "20-30 °C": a dash straight after a digit is a range, not a sign.
    if (/^[-−]/.test(m[0]) && /\d/.test(stem[start - 1] ?? "")) {
      value = -value;
      start += 1;
    }
    if (unitPhrases.some(([a, b]) => start >= a && start < b)) continue;
    let unit =
      leadingUnit(stem.slice(end)) ?? dioptre(stem, stem.slice(end)) ?? perUnit(stem.slice(end));
    // "18-32 °C", "20 to 30 K": the first number of a range takes the second's unit.
    if (!unit) {
      const range = new RegExp(`^\\s*(?:[-–]|to)\\s*(?:${NUMBER})`).exec(stem.slice(end));
      if (range) {
        const shared = leadingUnit(stem.slice(end + range[0].length));
        if (shared) unit = { ...shared, length: 0 };
      }
    }
    // A species, not a unit: "2A(g)", or a single capital letter glued to
    // the number in a reaction ("2A → B", "2A + B") or inside a function
    // argument ("det(2A)"). "(at 298K)", "(2A)" and "A → B: 300K" keep their units.
    if (unit && /^[A-Z][a-z]?\d*\((?:g|l|s|aq)\)$/.test(unit.unit)) continue;
    if (
      unit &&
      /^[A-Z]$/.test(unit.unit) &&
      /^[A-Z]/.test(stem.slice(end)) &&
      ((/[A-Za-z]\(\s*$/.test(stem.slice(Math.max(0, start - 8), start)) &&
        /^[A-Z][)^]/.test(stem.slice(end))) ||
        (/^[A-Z](?:\s*(?:→|⇌|⇄|->|\+(?!\s*\d)))/.test(stem.slice(end)) &&
          !/(?:\b(?:at|of|from)|=)\s*$/i.test(stem.slice(Math.max(0, start - 8), start))))
    )
      continue;
    const c = { value, start, end };
    if (isExcludedContext(stem, c, unit?.unit ?? null, spans)) continue;
    if (unit?.unit === "degF") continue;
    if (unit) end += unit.length;
    // A Celsius change ("rises by 20 °C") is a temperature interval: K.
    const interval =
      unit?.unit === "degC" &&
      /(?:\b(?:rises?|rose|risen|raised|increases?|increased|decreases?|decreased|falls?|fell|drops?|dropped|cooled|heated|lowered|warmed|changes?|changed)\s+by|\b(?:rise|increase|decrease|fall|drop|change|difference)\s+(?:in\s+temperature\s+)?of|Δ\s*T\s*=)\s*$/i.test(
        stem.slice(Math.max(0, start - 40), start),
      );
    const unitText = interval ? "K" : (unit?.unit ?? "1");
    const si = toSI(value, unitText)?.si ?? value;
    const symbol = assignedSymbol(stem, c.start);
    const role = roleOf(stem, c.start);
    out.push({
      ...(symbol && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(symbol) ? { symbol } : {}),
      value,
      unit: unitText,
      si,
      ...(role ? { role: role.slice(0, 80) } : {}),
      span: [c.start, end],
    });
  }
  return out;
}

// ------------------------------------------------------------------ target

const ASK =
  /\b(?:find|calculate|compute|determine|estimate|evaluate|obtain|what (?:is|are|will be|would be|was)|how (?:much|many|far|long|fast|high)|by how much)\b\s*(.*?)(?:\?|\.(?=\s|$)|$)/i;

export function detectTarget(stem: string, format: Format): Target {
  guardLength(stem);
  const kindByFormat: Record<Format, Target["kind"]> = {
    mcq_single: "choice",
    mcq_multi: "choice",
    assertion_reason: "choice",
    match_columns: "choice",
    numerical: "numeric",
    integer: "numeric",
    expression: "expression",
    subjective: /\b(?:prove|show that|derive)\b/i.test(stem) ? "proof" : "fact",
  };
  const kind = kindByFormat[format];
  const sentences = stem.split(/(?<=[?]|\.(?=\s))\s+/);
  const asking =
    [...sentences].reverse().find((s) => ASK.test(s)) ??
    [...sentences].reverse().find((s) => /_{3,}|\bis\s*[.?]?\s*$/.test(s)) ??
    [...sentences].reverse().find((s) => !/^\(/.test(s.trim())) ??
    stem;
  const desc = (ASK.exec(asking)?.[1] ?? asking)
    .replace(/\(\s*in\s+[^)]*\)|\bin\s+(?:units?\s+of\s+)?[A-Za-zΩμ°%][\w°%/^·⁻¹²³\- ]{0,40}$/i, "")
    .replace(/^(?:the|its|their|his|her)\s+/i, "")
    .trim()
    .slice(0, 200);
  let unit: string | undefined;
  const um =
    /\(\s*in\s+([^)]{1,30})\)/i.exec(stem) ??
    /\bin\s+(?:units?\s+of\s+)?([A-Za-zΩμ°%][A-Za-z0-9Ω°%/^·⁻¹²³\- ]{0,25}?)\s*(?:[.?,;)]|$)/i.exec(
      asking,
    );
  if (um && kind === "numeric") unit = unitFromWords(um[1]!);
  return { kind, description: desc || "unknown", ...(unit ? { unit } : {}) };
}

// ------------------------------------------------------------------ entry point

/** The stem without inline options "(a) … (b) …", which are not data. */
export function stemBeforeInlineOptions(stem: string): string {
  if (!hasInlineOptions(stem)) return stem;
  const first = /(?:^|\s)\(\s*(?:[aA]|1)\s*\)\s*\S/.exec(stem);
  return first ? stem.slice(0, first.index) : stem;
}

export function understand(
  stem: string,
  options?: Readonly<Record<string, string>>,
): Understanding {
  guardLength(stem);
  const format = detectFormat(stem, options);
  const body = stemBeforeInlineOptions(stem);
  return { format, quantities: extractQuantities(body), target: detectTarget(body, format.type) };
}
