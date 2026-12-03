import { ExprError, parse, type Node } from "./expr/parser.ts";

/**
 * Units and dimensional analysis. A unit is a scale factor to SI plus a
 * dimension vector over the seven SI base quantities. Offset units
 * (°C, °F) are deliberately not supported: a temperature *difference*
 * in K is unambiguous, an absolute °C value is not. EIE-01 labels
 * absolute Celsius readings "degC" in Quantity.unit; understand.ts toSI()
 * converts them, and this parser still refuses them.
 */
export type Dimension = readonly [number, number, number, number, number, number, number];
// order: length, mass, time, current, temperature, amount, luminous intensity

export type UnitValue = { readonly scale: number; readonly dim: Dimension };

const D = (l = 0, m = 0, t = 0, i = 0, th = 0, n = 0, j = 0): Dimension => [l, m, t, i, th, n, j];
const DIMENSIONLESS = D();

const BASE: Record<string, UnitValue> = {
  m: { scale: 1, dim: D(1) },
  g: { scale: 1e-3, dim: D(0, 1) },
  s: { scale: 1, dim: D(0, 0, 1) },
  A: { scale: 1, dim: D(0, 0, 0, 1) },
  K: { scale: 1, dim: D(0, 0, 0, 0, 1) },
  mol: { scale: 1, dim: D(0, 0, 0, 0, 0, 1) },
  cd: { scale: 1, dim: D(0, 0, 0, 0, 0, 0, 1) },
  N: { scale: 1, dim: D(1, 1, -2) },
  J: { scale: 1, dim: D(2, 1, -2) },
  W: { scale: 1, dim: D(2, 1, -3) },
  Pa: { scale: 1, dim: D(-1, 1, -2) },
  C: { scale: 1, dim: D(0, 0, 1, 1) },
  V: { scale: 1, dim: D(2, 1, -3, -1) },
  ohm: { scale: 1, dim: D(2, 1, -3, -2) },
  Ω: { scale: 1, dim: D(2, 1, -3, -2) },
  F: { scale: 1, dim: D(-2, -1, 4, 2) },
  T: { scale: 1, dim: D(0, 1, -2, -1) },
  Wb: { scale: 1, dim: D(2, 1, -2, -1) },
  H: { scale: 1, dim: D(2, 1, -2, -2) },
  Hz: { scale: 1, dim: D(0, 0, -1) },
  L: { scale: 1e-3, dim: D(3) },
  eV: { scale: 1.602176634e-19, dim: D(2, 1, -2) },
  atm: { scale: 101325, dim: D(-1, 1, -2) },
  bar: { scale: 1e5, dim: D(-1, 1, -2) },
  cal: { scale: 4.184, dim: D(2, 1, -2) },
  min: { scale: 60, dim: D(0, 0, 1) },
  h: { scale: 3600, dim: D(0, 0, 1) },
  day: { scale: 86400, dim: D(0, 0, 1) },
  yr: { scale: 3.15576e7, dim: D(0, 0, 1) }, // Julian year, 365.25 d
  rad: { scale: 1, dim: DIMENSIONLESS },
  deg: { scale: Math.PI / 180, dim: DIMENSIONLESS },
  M: { scale: 1000, dim: D(-3, 0, 0, 0, 0, 1) }, // molarity, mol/L
  u: { scale: 1.6605390666e-27, dim: D(0, 1) }, // atomic mass unit
};

/** Units that never take an SI prefix (avoids "min" = milli-inch style surprises). */
const NO_PREFIX = new Set([
  "min",
  "h",
  "day",
  "yr",
  "atm",
  "bar",
  "deg",
  "rad",
  "M",
  "u",
  "ohm",
  "Ω",
  "cd",
  "mol",
]);

const PREFIXES: Record<string, number> = {
  G: 1e9,
  M: 1e6,
  k: 1e3,
  c: 1e-2,
  m: 1e-3,
  u: 1e-6,
  μ: 1e-6,
  µ: 1e-6,
  n: 1e-9,
  p: 1e-12,
};

export function lookupUnit(symbol: string): UnitValue | undefined {
  const direct = BASE[symbol];
  if (direct) return direct;
  for (const [prefix, factor] of Object.entries(PREFIXES)) {
    if (symbol.startsWith(prefix) && symbol.length > prefix.length) {
      const rest = symbol.slice(prefix.length);
      const base = BASE[rest];
      if (base && !NO_PREFIX.has(rest)) return { scale: base.scale * factor, dim: base.dim };
    }
  }
  return undefined;
}

const mul = (a: UnitValue, b: UnitValue): UnitValue => ({
  scale: a.scale * b.scale,
  dim: a.dim.map((x, k) => x + (b.dim[k] ?? 0)) as unknown as Dimension,
});
const pow = (a: UnitValue, p: number): UnitValue => ({
  scale: a.scale ** p,
  dim: a.dim.map((x) => x * p) as unknown as Dimension,
});

function unitWalk(n: Node): UnitValue {
  switch (n.kind) {
    case "var": {
      const u = lookupUnit(n.name);
      if (!u) throw new ExprError(`Unknown unit '${n.name}'`, 0);
      return u;
    }
    case "num":
      if (n.value === 1) return { scale: 1, dim: DIMENSIONLESS };
      throw new ExprError("Numbers are not allowed inside a unit", 0);
    case "bin":
      if (n.op === "*") return mul(unitWalk(n.left), unitWalk(n.right));
      if (n.op === "/") return mul(unitWalk(n.left), pow(unitWalk(n.right), -1));
      if (n.op === "^") return pow(unitWalk(n.left), exponentOf(n.right));
      throw new ExprError(`'${n.op}' is not allowed in a unit`, 0);
    case "neg":
    case "call":
      throw new ExprError("Invalid unit", 0);
  }
}

function exponentOf(n: Node): number {
  if (n.kind === "num") return n.value;
  if (n.kind === "neg" && n.arg.kind === "num") return -n.arg.value;
  throw new ExprError("Unit exponents must be numbers", 0);
}

/** Parses "m/s^2", "kg m s^-2", "J/(mol K)", "N·m", "km/h". Empty → dimensionless. */
export function parseUnit(src: string): UnitValue {
  const trimmed = src.trim();
  if (trimmed === "") return { scale: 1, dim: DIMENSIONLESS };
  // Whitespace and middle dots between unit symbols mean multiplication.
  const normalised = trimmed
    .replace(/[·⋅]/g, "*")
    .replace(/([A-Za-zΩμµ0-9)])\s+(?=[A-Za-zΩμµ(])/g, "$1*")
    .replace(/Ω/g, "ohm")
    .replace(/[μµ]/g, "u");
  return unitWalk(parse(normalised));
}

export function sameDimension(a: Dimension, b: Dimension): boolean {
  return a.every((x, k) => Math.abs(x - (b[k] ?? 0)) < 1e-9);
}

export type Quantity = { readonly value: number; readonly unit: UnitValue; readonly si: number };

/**
 * Parses a written quantity: "9.8 m/s^2", "3.0e8 m s^-1", "2.5 × 10^3 J",
 * "-4.2kJ". The number may use ×10^n or e-notation.
 */
export function parseQuantity(src: string): Quantity {
  const s = src.trim().replace(/−/g, "-");
  const m =
    /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:\s*[×x*]\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?)?\s*(.*)$/.exec(
      s,
    );
  if (!m || m[1] === undefined) throw new ExprError("Expected a number", 0);
  const mantissa = Number(m[1]);
  const exponent = m[2] === undefined ? 0 : Number(m[2]);
  const value = mantissa * 10 ** exponent;
  const unit = parseUnit(m[3] ?? "");
  return { value, unit, si: value * unit.scale };
}

/**
 * Whether an answer's text carries a unit (letters other than an exponent's
 * "e" or a "× 10" multiplier). Grading and verification share this rule.
 */
export function hasUnitText(text: string): boolean {
  return /[A-Za-zΩμµ°]/.test(text.replace(/[eE][+-]?\d+/g, "").replace(/×\s*10|x\s*10/g, ""));
}
