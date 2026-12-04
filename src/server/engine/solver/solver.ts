/**
 * EIE-03 solver core (P1-M3): plan search over the Knowledge Layer formula
 * library, from the quantities EIE-01 read to the quantity asked for.
 *
 * What it does:
 *   1. Binds each quantity to a formula variable by explicit symbol, then
 *      by dimension, then by the words just before it ("initial", "final",
 *      "launch" …). A quantity that still fits several variables is
 *      ambiguous: every reading is tried (step 4).
 *   2. Binds the target the same way from its description.
 *   3. Forward-chains: any formula with exactly one unknown variable gives
 *      that variable, evaluated directly when it is the defined quantity,
 *      or as the unique root of the formula's equation within the
 *      variable's domain otherwise (two roots → not used).
 *   4. Accepts an answer only when every feasible reading of the ambiguous
 *      quantities gives the same value; otherwise abstains.
 *
 * It never decides that an answer is correct. The SolutionGraph it returns
 * is unverified until EIE-04 (P1-M4) judges it; see qr/invariants.ts.
 * Pure: the caller passes the Knowledge Layer entries (no filesystem).
 */
import { inHouseEngine as cas, printExpression } from "../cas/index.ts";
import { evaluateNode } from "../expr/evaluate.ts";
import { freeVariables, parse, type Node } from "../expr/parser.ts";
import { validateGraph } from "../qr/invariants.ts";
import type { Quantity, SolutionGraph, SolutionNode, Target } from "../qr/types.ts";
import { toSI } from "../understand/understand.ts";
import { parseUnit, sameDimension, type Dimension } from "../units.ts";

export const SOLVER_VERSION = "eie-03/7";

export type SolverFormula = {
  readonly id: string;
  readonly subject: string;
  readonly defines: string;
  readonly expr: string;
  readonly variables: readonly {
    readonly symbol: string;
    readonly meaning: string;
    readonly unit: string;
  }[];
  readonly validity: readonly string[];
  readonly domains?: Readonly<Record<string, readonly [number | null, number | null]>>;
};

export type SolverConstant = {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly value: number;
  readonly unit: string;
};

export type SolverKnowledge = {
  /** Knowledge Layer version (loadKnowledge().version). */
  readonly version: string;
  readonly formulas: readonly SolverFormula[];
  readonly constants: readonly SolverConstant[];
};

export type SolveInput = {
  readonly stem: string;
  readonly quantities: readonly Quantity[];
  readonly target?: Target;
};

export type AbstainReason =
  | "no_target"
  | "target_not_in_library"
  | "target_ambiguous"
  | "conflicting_values"
  | "no_plan"
  | "readings_disagree"
  | "too_many_readings"
  | "out_of_domain"
  | "sign_ambiguous"
  | "distance_vs_displacement"
  | "acceleration_sign_unclear"
  | "angle_reference_unclear"
  | "beyond_single_formula"
  | "internal";

export type SolveOutcome =
  | {
      readonly status: "solved";
      readonly graph: SolutionGraph;
      /** Value of the target in `unit` (the target's unit if EIE-01 gave a compatible one). */
      readonly value: number;
      readonly unit: string;
      readonly symbol: string;
      /** Knowledge Layer entries the graph uses, for provenance inheritance. */
      readonly used: readonly string[];
      /** Feasible readings that agreed (1 when nothing was ambiguous). */
      readonly readings: number;
    }
  | { readonly status: "abstained"; readonly reason: AbstainReason; readonly detail: string };

// ------------------------------------------------------------------ catalogue

type Var = {
  readonly key: string; // "<group>:<symbol>"
  readonly symbol: string;
  readonly unit: string;
  readonly scale: number;
  readonly dim: Dimension;
  readonly meanings: readonly string[];
};

type Relation = {
  readonly formula: SolverFormula;
  readonly defines: string; // key
  readonly vars: readonly string[]; // keys
  readonly node: Node; // expr with variables renamed to node ids
  /**
   * The formula's own domain limits, by variable key. Per formula, not per
   * variable: a launch speed u ≥ 0 must not forbid a negative initial
   * velocity in v = u + at.
   */
  readonly domains: ReadonlyMap<string, readonly [number, number]>;
};

/** Physics and chemistry share one namespace (mass m is mass in both); mathematics has its own. */
const group = (subject: string) => (subject === "mathematics" ? "mat" : "sci");
const nodeIdOf = (key: string) => key.replace(":", "_");

function buildCatalogue(formulas: readonly SolverFormula[]) {
  const vars = new Map<string, Var>();
  const relations: Relation[] = [];
  for (const f of formulas) {
    const g = group(f.subject);
    let ok = true;
    const rename: Record<string, string> = {};
    // Staged: a formula that fails later (bad unit, clash) must not leak earlier variables.
    const staged = new Map<string, Var>();
    for (const v of f.variables) {
      const key = `${g}:${v.symbol}`;
      let u;
      try {
        u = parseUnit(v.unit);
      } catch {
        ok = false;
        break;
      }
      const prev = staged.get(key) ?? vars.get(key);
      if (prev && !sameDimension(prev.dim, u.dim)) {
        ok = false; // same symbol, different dimension: the library is inconsistent; skip
        break;
      }
      staged.set(key, {
        key,
        symbol: v.symbol,
        unit: prev?.unit ?? v.unit,
        scale: prev?.scale ?? u.scale,
        dim: u.dim,
        meanings: [...(prev?.meanings ?? []), v.meaning],
      });
      rename[v.symbol] = nodeIdOf(key);
    }
    if (!ok) continue;
    let node: Node;
    try {
      node = renameVars(parse(f.expr), rename);
    } catch {
      continue;
    }
    for (const [k, v] of staged) vars.set(k, v);
    const domains = new Map<string, readonly [number, number]>();
    for (const [sym, [lo, hi]] of Object.entries(f.domains ?? {}))
      domains.set(`${g}:${sym}`, [lo ?? -Infinity, hi ?? Infinity]);
    relations.push({
      formula: f,
      domains,
      defines: `${g}:${f.defines}`,
      vars: f.variables.map((v) => `${g}:${v.symbol}`),
      node,
    });
  }
  return { vars, relations };
}

function renameVars(n: Node, map: Readonly<Record<string, string>>): Node {
  switch (n.kind) {
    case "num":
      return n;
    case "var":
      return map[n.name] ? { kind: "var", name: map[n.name]! } : n;
    case "neg":
      return { kind: "neg", arg: renameVars(n.arg, map) };
    case "bin":
      return { ...n, left: renameVars(n.left, map), right: renameVars(n.right, map) };
    case "call":
      return { ...n, args: n.args.map((a) => renameVars(a, map)) };
  }
}

function substitute(n: Node, values: ReadonlyMap<string, number>): Node {
  switch (n.kind) {
    case "num":
      return n;
    case "var": {
      const v = values.get(n.name);
      return v === undefined ? n : { kind: "num", value: v };
    }
    case "neg":
      return { kind: "neg", arg: substitute(n.arg, values) };
    case "bin":
      return { ...n, left: substitute(n.left, values), right: substitute(n.right, values) };
    case "call":
      return { ...n, args: n.args.map((a) => substitute(a, values)) };
  }
}

// ------------------------------------------------------------------ words

const STOP = new Set(
  "a an the of to in on at by with is are was be its it his her their this that and or for from as into after before then find calculate compute determine what how much many does do which body object".split(
    " ",
  ),
);
const SYNONYM: Record<string, string> = {
  velocity: "speed",
  launch: "initial",
  projected: "initial",
  thrown: "initial",
  launched: "initial",
  fired: "initial",
  kicked: "initial",
  initially: "initial",
  start: "initial",
  starts: "initial",
  from: "initial",
  final: "final",
  finally: "final",
  reaches: "final",
  attains: "final",
  becomes: "final",
  to: "final",
  far: "displacement",
  distance: "displacement",
  travel: "displacement",
  travels: "displacement",
  covered: "displacement",
  covers: "displacement",
  long: "time",
  taken: "time",
  high: "height",
  moles: "amount",
  mole: "amount",
  mol: "amount",
  number: "amount",
  concentration: "molarity",
  molar: "molar",
  weight: "mass",
  voltage: "potential",
  emf: "potential",
  resistor: "resistance",
};

function words(text: string, ignoreFinalCue = false): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (STOP.has(raw) && !SYNONYM[raw]) continue;
    const w = SYNONYM[raw] ?? raw.replace(/(?<=[a-z]{3})s$/, "");
    if (ignoreFinalCue && raw === "to") continue;
    out.add(w);
  }
  return out;
}

/** Best match of a word set against a variable's meanings: overlap − ½ × unmatched meaning words. */
function score(ws: ReadonlySet<string>, v: Var): number {
  let best = 0;
  for (const m of v.meanings) {
    const mw = words(m, true);
    let hit = 0;
    for (const w of mw) if (ws.has(w)) hit++;
    if (hit) best = Math.max(best, hit - 0.5 * (mw.size - hit));
  }
  return best;
}

/** Candidates with the highest positive score; all of `cands` if none scores. */
function best(cands: readonly Var[], ws: ReadonlySet<string>): Var[] {
  const scored = cands.map((v) => [v, score(ws, v)] as const);
  const top = Math.max(0, ...scored.map(([, s]) => s));
  return top > 0 ? scored.filter(([, s]) => s === top).map(([v]) => v) : [...cands];
}

// ------------------------------------------------------------------ binding

/** Marks a given whose role no word states; only its fit with one formula chose it. */
export const BY_FIT = "(role not stated; chosen by fit with one formula)";

type Given = { readonly key: string; readonly si: number; readonly note: string };
type Slot = {
  readonly options: readonly Var[];
  readonly si: number;
  readonly text: string;
  /** True when words near the value chose these options; false for the same-dimension fallback. */
  readonly worded: boolean;
  /** Set when locality pruning, not wording, left the options (see below). */
  readonly byFit?: boolean;
};

const isAngleUnit = (u: string) => u === "deg" || u === "rad";
const ANGLE_REFERENCE =
  /\bvertical\w*|\bbelow\s+the\s+horizontal|\bdepression\b|\bdownward\w*|\by[\s-]*axis\b|\bupward\s+direction\b|\bincline\w*/i;
/**
 * Wording that a single formula chain on level ground does not cover: two
 * phases or a total, an optimum or a special point, a changed condition, a
 * height above a surface, several equal or combined parts. The solver does
 * not model these, so it abstains rather than answer the simpler question.
 */
const BEYOND_SINGLE_FORMULA =
  /\btotal\b|\baltogether\b|\bthen\b|\bafter\s+(?:it\s+)?reach\w*|\bmaximum\s+range\b|\bhighest\s+point\b|\bincline\w*|\bslope\b|\bcliff\b|\btower\b|\btop\s+of\b|\bnew\b|\bdoubled?\b|\bhalved?\b|\btripled?\b|\b(?:from|at)\s+a\s+height\b|\babove\s+(?:its|the)\s+surface\b|\beach\b|\bseries\b|\bparallel\b|\bfriction\w*/i;
/** A force on a body moving vertically: gravity would have to be added. */
const FORCE_WORD = /\bforce\b|\bpull\w*\b|\bpush\w*\b|\btension\b/i;
const VERTICAL_WORD =
  /\blift\w*|\bhoist\w*|\braise[sd]?\b|\bvertical\w*|\bupwards?\b|\brope\b|\belevator\b/i;
const ASK_WORDS =
  /\b(?:find|calculate|determine|compute|what\s+(?:is|are|will)|how\s+(?:much|long|far|high|many|fast))\b/gi;
const ACCELERATION: Dimension = [1, 0, -2, 0, 0, 0, 0];
const VELOCITY: Dimension = [1, 0, -1, 0, 0, 0, 0];
const MOTION_WORD = /\b(?:(decelerat\w*|retard\w*|slow\w*\s+down|brak\w*)|accelerat\w*)\b/gi;
/**
 * True when the motion word nearest before the number is a deceleration word
 * ("decelerates at 2", "a retardation of 2"), not when a deceleration word is
 * merely nearby ("the brakes fail and it accelerates at 2").
 */
const SIGN_CUE =
  /\b(?:decelerat\w*|retard\w*|slow\w*|brak\w*|reduc\w*|decreas\w*|dimin\w*|declin\w*|los(?:e|es|ing|t)|fall\w*|drop\w*|negative|opposite|against|stop\w*|rest)\b/i;
/**
 * Verbs that state the body speeds up. A bare noun "acceleration" is not
 * enough: gravity on a rising body, friction, resistance and opposing fields
 * all give an acceleration against the motion in words no list can cover. The
 * slowing and direction cues are checked separately and always win.
 */
const SPEEDS_UP =
  /\b(?:accelerates|accelerating|accelerated|speeds?\s+up|speeding\s+up|(?:gains?|gaining|picks?\s+up|picking\s+up)\s+speed)\b/i;
/** Direction words: an acceleration with a direction may oppose the motion; never guess its sign. */
const DIRECTION_CUE =
  /\b(?:up\w*|down\w*|vertical\w*|backward\w*|forwards?|towards?|north\w*|south\w*|east\w*|west\w*|ground|thrown|projected|tossed|fired|launched|throw\w*|direct\w*|oppos\w*|resist\w*|friction\w*|rough|revers\w*|gravit\w*|ris(?:e|es|ing)|rose|sky\w*|height|hurl\w*|shot|kick\w*|field)\b/i;

function lastMotionWordDecelerates(before: string): boolean {
  let last: RegExpExecArray | undefined;
  for (const m of before.matchAll(MOTION_WORD)) last = m;
  return last?.[1] !== undefined;
}

/** "ΔH = " just before a number, or "ΔG" leading a description → the library's dH, dG. */
const DELTA_BEFORE = /(?:Δ|\\Delta\s*|delta\s+)([A-Za-z])\s*(?:=|is|of)?\s*$/i;
const DELTA_LEAD = /^\s*(?:the\s+)?(?:Δ|\\Delta\s*)([A-Za-z])\b/;

function bindQuantities(stem: string, qs: readonly Quantity[], vars: ReadonlyMap<string, Var>) {
  const fixed: Given[] = [];
  const slots: Slot[] = [];
  let signUnclear = false;
  const all = [...vars.values()];
  // Stated in words, not numbers; these take the variable before any number can.
  const cued = new Set<string>();
  const cue = (re: RegExp, key: string, note: string) => {
    if (vars.has(key) && re.test(stem)) {
      fixed.push({ key, si: 0, note });
      cued.add(key);
    }
  };
  cue(/\bfrom rest\b|\bis dropped\b/i, "sci:u", "stated in words: starts from rest, so u = 0");
  cue(
    /\b(?:comes?|brought|coming) to (?:rest|a stop)\b|\bstops\b|\b(?:time|distance)\b[^.?]{0,20}\bto (?:stop|rest)\b/i,
    "sci:v",
    "stated in words: comes to rest, so v = 0",
  );
  // The sign of a given acceleration matters only for a body already moving. A
  // negative given value means the question uses signed components throughout.
  const givenSI = qs.map((q) => toSI(q.value, q.unit));
  const moving = givenSI.some((g) => g && sameDimension(g.dim, VELOCITY) && g.si > 0);
  const signed = givenSI.some(
    (g) => g && g.si < 0 && (sameDimension(g.dim, VELOCITY) || sameDimension(g.dim, ACCELERATION)),
  );
  qs.forEach((q, i) => {
    const si = toSI(q.value, q.unit);
    if (!si) return;
    const text = stem.slice(q.span[0], q.span[1]);
    const delta = DELTA_BEFORE.exec(stem.slice(Math.max(0, q.span[0] - 12), q.span[0]));
    const symbol = q.symbol ?? (delta ? `d${delta[1]}` : undefined);
    let cands = all.filter((v) => sameDimension(v.dim, si.dim));
    const dimless = si.dim.every((d) => d === 0);
    if (dimless && !symbol)
      cands = isAngleUnit(q.unit)
        ? cands.filter((v) => v.meanings.some((m) => /angle/.test(m)))
        : [];
    cands = cands.filter((v) => !cued.has(v.key));
    if (symbol) {
      // "R = 8.314 J/(mol K)" names R_g: the library subscripts symbols that clash (R_g, R_b, R_e).
      const exact = cands.filter((v) => v.symbol === symbol);
      const prefixed = cands.filter((v) => v.symbol.startsWith(`${symbol}_`));
      if (exact.length) cands = exact;
      else if (prefixed.length) cands = prefixed;
      else if (dimless) cands = [];
    }
    if (!cands.length) return;
    // Words between the previous quantity and this one (at most 60 characters), plus EIE-01's role.
    const from = Math.max(i > 0 ? qs[i - 1]!.span[1] : 0, q.span[0] - 60);
    const before = stem.slice(from, q.span[0]);
    const ws = words(`${before} ${q.role ?? ""}`);
    let top = best(cands, ws);
    const worded = cands.some((v) => score(ws, v) > 0);
    // A bare "velocity"/"speed" with no initial/final cue could be either end of
    // the motion: keep both readings so that disagreement leads to abstention.
    if (
      !ws.has("initial") &&
      !ws.has("final") &&
      top.some((v) => v.key === "sci:u" || v.key === "sci:v")
    ) {
      const both = cands.filter((v) => v.key === "sci:u" || v.key === "sci:v");
      top = [...new Set([...top, ...both])];
    }
    // "decelerates at 2 m/s^2", "retardation of 2 m/s^2", "brakes … 4 m/s^2": the
    // magnitude is given, the acceleration is negative (along the initial velocity).
    let value = si.si;
    let note = `given: ${text}`;
    if (sameDimension(si.dim, ACCELERATION) && value > 0 && top.some((v) => v.key === "sci:a")) {
      if (lastMotionWordDecelerates(before)) {
        value = -value;
        note = `given: ${text}, a deceleration, so a = −${text}`;
      } else if (
        SIGN_CUE.test(stem.replace(/\bfrom\s+rest\b/gi, "")) ||
        DIRECTION_CUE.test(stem.replace(/\b(?:speeds?|speeding|picks?|picking)\s+up\b/gi, "")) ||
        (moving && !signed && !SPEEDS_UP.test(stem))
      ) {
        // Safe default: for a moving body, a positive acceleration is used only when
        // the stem says it speeds up (or uses signed values) and nothing signals slowing ("a 2 m/s^2 deceleration",
        // "is losing speed", "speed decreasing") or gives a direction ("10 m/s^2
        // downward", "towards the south"). Otherwise the sign is not tied to
        // the value reliably, so abstain rather than guess.
        signUnclear = true;
      }
    }
    if (top.length === 1) fixed.push({ key: top[0]!.key, si: value, note });
    else slots.push({ options: top, si: value, text, worded });
  });
  return { fixed, slots, signUnclear };
}

const ASK_WORD = /\bhow (far|long|fast|high|much|many)\b/i;

function targetCandidates(stem: string, target: Target, vars: ReadonlyMap<string, Var>) {
  // Every variable competes, including ones already given: if the best match is
  // a given quantity the reading is wrong somewhere, and the caller abstains
  // rather than settling for the next best (which may be the opposite quantity).
  let cands = [...vars.values()];
  const delta = DELTA_LEAD.exec(target.description);
  const tsym = target.symbol ?? (delta ? `d${delta[1]}` : undefined);
  if (tsym) {
    const exact = cands.filter((v) => v.symbol === tsym);
    if (exact.length) return exact;
  }
  if (target.unit) {
    const si = toSI(1, target.unit);
    if (si) cands = cands.filter((v) => sameDimension(v.dim, si.dim));
  }
  // The description up to the first number ("number of moles in 9 g …" → "number of moles in").
  const desc = target.description.split(/\d/)[0] ?? "";
  const ask = ASK_WORD.exec(stem)?.[1] ?? "";
  const ws = words(`${desc} ${ask}`, true);
  const scored = cands.map((v) => [v, score(ws, v)] as const).filter(([, s]) => s > 0);
  const top = Math.max(0, ...scored.map(([, s]) => s));
  return scored.filter(([, s]) => s === top).map(([v]) => v);
}

// ------------------------------------------------------------------ planning

type Derived = {
  readonly key: string;
  readonly si: number;
  readonly relation?: Relation;
  readonly inverted?: boolean;
  readonly inputs: readonly string[];
  readonly constant?: SolverConstant;
  readonly signAmbiguous?: boolean;
  readonly note: string;
};

/**
 * Library variables that may be filled from the constants store when the
 * question gives no value, and which constant fills each. Explicit, so a
 * future variable that happens to share a constant's symbol (c, h) is never
 * filled by coincidence.
 */
const CONSTANT_FOR: Record<string, string> = {
  "sci:g": "g_n",
  "sci:G": "G",
  "sci:R_g": "R_g",
  // P1-M8: h is only ever the Planck constant in the library (a height is h_g), and N_A
  // only the Avogadro constant.
  "sci:h": "h",
  "sci:N_A": "N_A",
};
/** Standard gravity is Earth's: never assumed for a question set elsewhere. */
const OTHER_BODY =
  /\b(?:moon|lunar|mars|martian|jupiter|venus|mercury|saturn|planet|asteroid|another (?:body|world))\b/i;

function evalAt(n: Node, values: ReadonlyMap<string, number>): number | undefined {
  try {
    const scope: Record<string, number> = {};
    for (const [k, v] of values) scope[k] = v;
    return evaluateNode(n, scope);
  } catch {
    return undefined;
  }
}

type Chained =
  | {
      readonly kind: "ok";
      readonly known: Map<string, Derived>;
      /** A variable whose value lay outside the domain of a formula that needed it. */
      readonly outOfDomain?: string;
    }
  | { readonly kind: "conflict" };

const ALL: readonly [number, number] = [-Infinity, Infinity];
const domainOf = (r: Relation, key: string) => r.domains.get(key) ?? ALL;
const inDomain = (r: Relation, key: string, si: number) => {
  const [lo, hi] = domainOf(r, key);
  return si >= lo - 1e-12 && si <= hi + 1e-12;
};

/** Forward chaining from the givens; returns every value derivable. */
function chain(
  stem: string,
  givens: readonly Given[],
  vars: ReadonlyMap<string, Var>,
  relations: readonly Relation[],
  constants: readonly SolverConstant[],
  target: string,
): Chained {
  const known = new Map<string, Derived>();
  for (const g of givens) {
    const prev = known.get(g.key);
    if (prev && Math.abs(prev.si - g.si) > 1e-9 * Math.max(Math.abs(prev.si), Math.abs(g.si)))
      return { kind: "conflict" };
    known.set(g.key, { key: g.key, si: g.si, inputs: [], note: g.note });
  }
  // Library constants for variables the question did not give.
  for (const v of vars.values()) {
    if (known.has(v.key)) continue;
    const sym = CONSTANT_FOR[v.key];
    if (!sym || (v.key === "sci:g" && OTHER_BODY.test(stem))) continue;
    const c = constants.find((k) => k.symbol === sym);
    if (!c) continue;
    let cu;
    try {
      cu = parseUnit(c.unit);
    } catch {
      continue;
    }
    if (!sameDimension(cu.dim, v.dim)) continue;
    known.set(v.key, {
      key: v.key,
      si: c.value * cu.scale,
      inputs: [],
      constant: c,
      note: `library constant ${c.name}`,
    });
  }
  const vals = () => new Map([...known.values()].map((d) => [nodeIdOf(d.key), d.si]));
  let outOfDomain: string | undefined;
  for (let round = 0; round < 32 && !known.has(target); round++) {
    let progress = false;
    // Direct evaluations first, then inversions, so the simplest route wins.
    for (const pass of ["forward", "invert"] as const) {
      for (const r of relations) {
        const unknown = r.vars.filter((k) => !known.has(k));
        const uniq = [...new Set(unknown)];
        if (uniq.length !== 1) continue;
        const k = uniq[0]!;
        // A value known only up to sign (from a square root) may not feed another formula.
        if (r.vars.some((x) => x !== k && known.get(x)?.signAmbiguous)) continue;
        const forward = k === r.defines;
        if ((pass === "forward") !== forward) continue;
        // An input outside this formula's domain (a 120° launch angle, negative g):
        // the formula does not describe the situation, so it is not used.
        const bad = r.vars.find((x) => x !== k && !inDomain(r, x, known.get(x)!.si));
        if (bad) {
          outOfDomain ??= bad;
          continue;
        }
        const values = vals();
        const v = vars.get(k)!;
        let si: number | undefined;
        if (forward) si = evalAt(r.node, values);
        else si = invert(r, k, values);
        if (si === undefined || !Number.isFinite(si)) continue;
        if (!inDomain(r, k, si)) continue;
        known.set(k, {
          key: k,
          si,
          relation: r,
          inverted: !forward,
          // v = sqrt(u² + 2as) gives |v|; the sign is free unless the domain fixes it.
          signAmbiguous:
            forward && r.node.kind === "call" && r.node.fn === "sqrt" && domainOf(r, k)[0] < 0,
          inputs: r.vars.filter((x) => x !== k),
          note: forward
            ? `${r.formula.id}: ${r.formula.defines} = ${r.formula.expr}`
            : `${r.formula.id} solved for ${v.symbol} (the only root in its domain)`,
        });
        progress = true;
      }
      if (progress) break;
    }
    if (!progress) break;
  }
  return { kind: "ok", known, ...(outOfDomain ? { outOfDomain } : {}) };
}

/** Unique root of defines − expr = 0 for the unknown, within its domain. */
function invert(r: Relation, key: string, values: ReadonlyMap<string, number>): number | undefined {
  const [dlo, dhi] = domainOf(r, key);
  const id = nodeIdOf(key);
  const lhs = values.get(nodeIdOf(r.defines));
  if (lhs === undefined) return undefined;
  const eq = substitute(
    { kind: "bin", op: "-", left: { kind: "num", value: lhs }, right: r.node },
    values,
  );
  if ([...freeVariables(eq)].some((x) => x !== id)) return undefined;
  const lo = Number.isFinite(dlo) ? dlo : -1e6;
  const hi = Number.isFinite(dhi) ? dhi : 1e6;
  const res = cas.solve(printExpression(eq), id, [lo, hi]);
  if (!res.ok) return undefined;
  const inDomain = res.value.roots.filter((t) => t >= dlo - 1e-12 && t <= dhi + 1e-12);
  // An incomplete polynomial root list could hide a second root and make a pair look unique.
  if (!res.value.complete && res.method.startsWith("polynomial")) return undefined;
  // A scan (non-polynomial) over an unbounded domain may miss roots: only trust bounded scans.
  if (!res.value.complete && !(Number.isFinite(dlo) && Number.isFinite(dhi))) return undefined;
  if (inDomain.length !== 1) return undefined;
  // Back-substitute: the formula must hold at the root, relative to its terms.
  const root = inDomain[0]!;
  const rhs = evalAt(r.node, new Map([...values, [id, root]]));
  if (
    rhs === undefined ||
    Math.abs(rhs - lhs) > 1e-9 * Math.max(Math.abs(lhs), Math.abs(rhs), 1e-300)
  )
    return undefined;
  return root;
}

// ------------------------------------------------------------------ graph

function buildGraph(
  known: ReadonlyMap<string, Derived>,
  target: string,
  vars: ReadonlyMap<string, Var>,
  out: { unit: string; scale: number },
  knowledgeVersion: string,
): { graph: SolutionGraph; used: string[] } {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (k: string) => {
    if (seen.has(k)) return;
    seen.add(k);
    for (const i of known.get(k)!.inputs) visit(i);
    order.push(k);
  };
  visit(target);
  const used = new Set<string>();
  const nodes: SolutionNode[] = order.map((k) => {
    const d = known.get(k)!;
    const v = vars.get(k)!;
    const base = {
      id: nodeIdOf(k),
      value: d.si / v.scale,
      unit: v.unit,
      note: d.note.slice(0, 300),
    };
    if (d.constant) {
      used.add(d.constant.id);
      return { ...base, kind: "constant", ref: d.constant.id, inputs: [], assumes: [] };
    }
    if (!d.relation) return { ...base, kind: "given", inputs: [], assumes: [] };
    used.add(d.relation.formula.id);
    const inputs = d.inputs.map(nodeIdOf);
    const expr = printExpression(d.relation.node);
    return {
      ...base,
      kind: "formula",
      ref: d.relation.formula.id,
      inputs,
      assumes: [...d.relation.formula.validity],
      // Forward: the value is expr(inputs). Inverted: the node is the root of
      // `equation` = 0 in its own id (EIE-04 checks it by back-substitution).
      ...(d.inverted ? { equation: `${nodeIdOf(d.relation.defines)} - (${expr})` } : { expr }),
    } as SolutionNode;
  });
  const t = known.get(target)!;
  nodes.push({
    id: "answer",
    kind: "answer",
    inputs: [nodeIdOf(target)],
    expr: nodeIdOf(target),
    value: t.si / out.scale,
    unit: out.unit,
    assumes: [],
    note: `the value asked for, in ${out.unit}`,
  });
  return {
    graph: {
      nodes,
      answer: "answer",
      producedBy: { engine: "EIE-03", version: SOLVER_VERSION, knowledgeVersion },
    },
    used: [...used].sort(),
  };
}

// ------------------------------------------------------------------ entry

const MAX_READINGS = 64;

function product<T>(lists: readonly (readonly T[])[]): T[][] {
  return lists.reduce<T[][]>((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]]);
}

export function solveQuestion(input: SolveInput, kb: SolverKnowledge): SolveOutcome {
  const abstain = (reason: AbstainReason, detail: string): SolveOutcome => ({
    status: "abstained",
    reason,
    detail,
  });
  if (!input.target || input.target.kind !== "numeric")
    return abstain("no_target", "no numeric target was read from the question");
  // Library angles are above the horizontal; "30° with the vertical" or "below
  // the horizontal" needs a conversion the solver does not make. Do not guess.
  if (input.quantities.some((q) => isAngleUnit(q.unit)) && ANGLE_REFERENCE.test(input.stem))
    return abstain(
      "angle_reference_unclear",
      "the angle is measured from the vertical or below the horizontal, not above the horizontal",
    );
  if (
    BEYOND_SINGLE_FORMULA.test(input.stem) ||
    (FORCE_WORD.test(input.stem) && VERTICAL_WORD.test(input.stem))
  )
    return abstain(
      "beyond_single_formula",
      "the question has two phases, a special point, a changed condition, a height, combined parts or gravity on a lifted body; the solver does not model these",
    );
  if (
    (input.stem.match(ASK_WORDS)?.length ?? 0) > 1 ||
    /\b(?:find|calculate|determine)\b[^.?]*\band\s+(?:the|its|also)\b/i.test(input.stem)
  )
    return abstain("beyond_single_formula", "the question asks for more than one thing");
  const { vars, relations } = buildCatalogue(kb.formulas);
  const { fixed, slots, signUnclear } = bindQuantities(input.stem, input.quantities, vars);
  if (signUnclear)
    return abstain(
      "acceleration_sign_unclear",
      "the wording gives the acceleration a direction or describes slowing down, and its sign could not be tied to its value",
    );
  const fixedKeys = new Set(fixed.map((g) => g.key));
  const targets = targetCandidates(input.stem, input.target, vars);
  if (!targets.length)
    return abstain(
      "target_not_in_library",
      `no library quantity matches "${input.target.description.slice(0, 80)}"`,
    );
  if (targets.some((t) => fixedKeys.has(t.key)))
    return abstain(
      "target_ambiguous",
      `the quantity asked for (${targets.map((t) => t.symbol).join(" or ")}) reads as one already given`,
    );

  // Locality (P1-M8): with a larger library, a value whose words match no variable
  // ("covering 75 m") could be any length. Among a slot's options keep those that sit in
  // one formula with the most of the already-bound quantities and the target; with no such
  // formula, keep them all. Pruning runs only when the readings would otherwise exceed
  // MAX_READINGS (before P1-M8 such questions abstained). It is a guess, not a reading: a
  // value with no role in the problem ("held 3 m above") is bound to whatever variable is
  // left (a radius). So a value that no word placed is labelled BY_FIT in its given note,
  // and EIE-04 never verifies a graph with such a given.
  const anchor = new Set([...fixedKeys, ...targets.map((t) => t.key)]);
  const locality = (key: string) =>
    Math.max(
      0,
      ...relations
        .filter((r) => r.vars.includes(key))
        .map((r) => r.vars.filter((k) => k !== key && anchor.has(k)).length),
    );
  const count = () => slots.reduce((n, s) => n * s.options.length, 1) * targets.length;
  // Prune only where every reading could not be tried; otherwise all readings must agree.
  // Values no word placed go first; a slot that words narrowed to a tie ("force": F or
  // F_cp) is pruned only if the readings still exceed the limit, so its tie can still
  // decide the answer or make the readings disagree.
  for (const worded of [false, true]) {
    for (const [i, slot] of slots.entries()) {
      if (count() <= MAX_READINGS) break;
      if (slot.worded !== worded || slot.options.length < 2) continue;
      const top = Math.max(...slot.options.map((o) => locality(o.key)));
      if (top === 0) continue;
      const kept = slot.options.filter((o) => locality(o.key) === top);
      // Any value whose options pruning narrowed is labelled; EIE-04 never verifies it.
      slots[i] = { ...slot, options: kept, byFit: kept.length < slot.options.length };
    }
  }
  const readings = product(slots.map((s) => s.options));
  if (readings.length * targets.length > MAX_READINGS)
    return abstain(
      "too_many_readings",
      `${readings.length * targets.length} readings of the quantities`,
    );

  type Found = { known: Map<string, Derived>; target: string; steps: number };
  const found: Found[] = [];
  let conflicts = 0;
  let outOfDomain: string | undefined;
  for (const reading of readings) {
    const givens = [
      ...fixed,
      ...reading.map((v, i) => ({
        key: v.key,
        si: slots[i]!.si,
        note: slots[i]!.byFit ? `given: ${slots[i]!.text} ${BY_FIT}` : `given: ${slots[i]!.text}`,
      })),
    ];
    for (const t of targets) {
      if (givens.some((g) => g.key === t.key)) continue;
      const res = chain(input.stem, givens, vars, relations, kb.constants, t.key);
      // A reading that binds the target itself is not a reading of this question
      // ("initial velocity" asked, 20 m/s could be u or v): the other reading answers.
      if (res.kind === "conflict") {
        conflicts++;
        continue;
      }
      const known = res.known;
      if (res.outOfDomain && !known.has(t.key)) outOfDomain ??= vars.get(res.outOfDomain)!.symbol;
      if (!known.has(t.key)) continue;
      const steps = [...known.values()].filter((d) => d.relation).length;
      found.push({ known, target: t.key, steps });
    }
  }
  if (!found.length) {
    if (outOfDomain)
      return abstain(
        "out_of_domain",
        `the value given for ${outOfDomain} is outside the range the library formulas cover`,
      );
    if (conflicts && conflicts === readings.length * targets.length)
      return abstain("conflicting_values", "two different values were given for the same quantity");
    if (targets.length > 1 && !slots.length)
      return abstain(
        "target_ambiguous",
        `the target could be ${targets.map((t) => t.symbol).join(" or ")}`,
      );
    return abstain(
      "no_plan",
      "no chain of library formulas reaches the target from the given quantities",
    );
  }
  const targetKeys = new Set(found.map((f) => f.target));
  if (targetKeys.size > 1)
    return abstain(
      "target_ambiguous",
      `the target could be ${[...targetKeys].map((k) => vars.get(k)!.symbol).join(" or ")}`,
    );
  const ref = found[0]!.known.get(found[0]!.target)!.si;
  if (
    found.some((f) => Math.abs(f.known.get(f.target)!.si - ref) > 1e-9 * Math.max(1, Math.abs(ref)))
  )
    return abstain(
      "readings_disagree",
      "the quantities can be read in more than one way, giving different answers",
    );

  const chosen = found.reduce((a, b) => (b.steps < a.steps ? b : a));
  const tv = vars.get(chosen.target)!;
  const asked = `${input.target.description} ${ASK_WORD.exec(input.stem)?.[0] ?? ""}`.toLowerCase();
  const td = chosen.known.get(chosen.target)!;
  if (td.signAmbiguous) {
    // |v| is the same on both passes; the signed velocity is fixed only when nothing decelerates.
    const nonNegative = td.inputs.every((k) => (chosen.known.get(k)?.si ?? -1) >= 0);
    if (!/\bspeed\b/.test(asked) && !nonNegative)
      return abstain(
        "sign_ambiguous",
        "the formula gives the size of the velocity; its direction depends on which pass is meant",
      );
  }
  if (
    td.si < 0 &&
    /\b(?:speed|magnitude|how\s+(?:fast|far)|distance|travel\w*|cover\w*)\b/.test(asked)
  )
    // A speed or distance is a magnitude; the graph has no abs step, so a
    // negative computed value is never reported as one.
    return abstain(
      "sign_ambiguous",
      "the question asks for a magnitude (speed or distance) but the computed value is negative",
    );
  if (chosen.target === "sci:s" && /\b(?:distance|far|travel\w*|cover\w*)\b/.test(asked)) {
    // Distance equals |displacement| only if the body does not turn back.
    const u = chosen.known.get("sci:u")?.si;
    const a = chosen.known.get("sci:a")?.si;
    const t = chosen.known.get("sci:t")?.si;
    const v = chosen.known.get("sci:v")?.si;
    const turnsBack =
      u === undefined || a === undefined
        ? true
        : u * a >= 0
          ? false
          : t !== undefined
            ? t > -u / a
            : v !== undefined
              ? u * v < 0
              : true;
    if (turnsBack)
      return abstain(
        "distance_vs_displacement",
        "the body may turn back, so distance travelled can differ from displacement",
      );
  }
  let out = { unit: tv.unit, scale: tv.scale };
  if (input.target.unit && input.target.unit !== tv.unit) {
    try {
      const u = parseUnit(input.target.unit);
      if (sameDimension(u.dim, tv.dim)) out = { unit: input.target.unit, scale: u.scale };
    } catch {
      /* keep the variable's unit */
    }
  }
  const { graph, used } = buildGraph(chosen.known, chosen.target, vars, out, kb.version);
  const problems = validateGraph(graph);
  if (problems.length)
    return abstain("internal", `EIE-03 built an invalid graph: ${problems[0]!.message}`);
  const answer = graph.nodes.find((n) => n.id === "answer")!;
  return {
    status: "solved",
    graph,
    value: answer.value!,
    unit: out.unit,
    symbol: tv.symbol,
    used,
    readings: found.length,
  };
}
