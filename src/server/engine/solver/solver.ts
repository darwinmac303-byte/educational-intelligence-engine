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

export const SOLVER_VERSION = "eie-03/1";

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
  | "too_many_readings";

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
  readonly lo: number;
  readonly hi: number;
};

type Relation = {
  readonly formula: SolverFormula;
  readonly defines: string; // key
  readonly vars: readonly string[]; // keys
  readonly node: Node; // expr with variables renamed to node ids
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
    for (const v of f.variables) {
      const key = `${g}:${v.symbol}`;
      let u;
      try {
        u = parseUnit(v.unit);
      } catch {
        ok = false;
        break;
      }
      const dom = f.domains?.[v.symbol];
      const prev = vars.get(key);
      if (prev && !sameDimension(prev.dim, u.dim)) {
        ok = false; // same symbol, different dimension: the library is inconsistent; skip
        break;
      }
      vars.set(key, {
        key,
        symbol: v.symbol,
        unit: prev?.unit ?? v.unit,
        scale: prev?.scale ?? u.scale,
        dim: u.dim,
        meanings: [...(prev?.meanings ?? []), v.meaning],
        lo: Math.max(prev?.lo ?? -Infinity, dom?.[0] ?? -Infinity),
        hi: Math.min(prev?.hi ?? Infinity, dom?.[1] ?? Infinity),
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
    relations.push({
      formula: f,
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
  moving: "speed",
  travelling: "speed",
  traveling: "speed",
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

type Given = { readonly key: string; readonly si: number; readonly note: string };
type Slot = { readonly options: readonly Var[]; readonly si: number; readonly text: string };

const isAngleUnit = (u: string) => u === "deg" || u === "rad";

/** "ΔH = " just before a number, or "ΔG" leading a description → the library's dH, dG. */
const DELTA_BEFORE = /(?:Δ|\\Delta\s*|delta\s+)([A-Za-z])\s*(?:=|is|of)?\s*$/i;
const DELTA_LEAD = /^\s*(?:the\s+)?(?:Δ|\\Delta\s*)([A-Za-z])\b/;

function bindQuantities(stem: string, qs: readonly Quantity[], vars: ReadonlyMap<string, Var>) {
  const fixed: Given[] = [];
  const slots: Slot[] = [];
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
    /\b(?:comes?|brought|coming) to (?:rest|a stop)\b|\bstops\b/i,
    "sci:v",
    "stated in words: comes to rest, so v = 0",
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
    const ws = words(`${stem.slice(from, q.span[0])} ${q.role ?? ""}`);
    const top = best(cands, ws);
    if (top.length === 1) fixed.push({ key: top[0]!.key, si: si.si, note: `given: ${text}` });
    else slots.push({ options: top, si: si.si, text });
  });
  return { fixed, slots };
}

const ASK_WORD = /\bhow (far|long|fast|high|much|many)\b/i;

function targetCandidates(
  stem: string,
  target: Target,
  vars: ReadonlyMap<string, Var>,
  known: ReadonlySet<string>,
) {
  let cands = [...vars.values()].filter((v) => !known.has(v.key));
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
  readonly note: string;
};

const CONSTANT_ALIAS: Record<string, string> = { "sci:g": "g_n" };

function evalAt(n: Node, values: ReadonlyMap<string, number>): number | undefined {
  try {
    const scope: Record<string, number> = {};
    for (const [k, v] of values) scope[k] = v;
    return evaluateNode(n, scope);
  } catch {
    return undefined;
  }
}

/** Forward chaining from the givens; returns every value derivable. */
function chain(
  givens: readonly Given[],
  vars: ReadonlyMap<string, Var>,
  relations: readonly Relation[],
  constants: readonly SolverConstant[],
  target: string,
): Map<string, Derived> | undefined {
  const known = new Map<string, Derived>();
  for (const g of givens) {
    const prev = known.get(g.key);
    if (prev && Math.abs(prev.si - g.si) > 1e-9 * Math.max(1, Math.abs(g.si))) return undefined;
    known.set(g.key, { key: g.key, si: g.si, inputs: [], note: g.note });
  }
  // Library constants for variables the question did not give.
  for (const v of vars.values()) {
    if (known.has(v.key)) continue;
    const sym = CONSTANT_ALIAS[v.key] ?? v.symbol;
    const c = v.key.startsWith("sci:") ? constants.find((k) => k.symbol === sym) : undefined;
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
  for (let round = 0; round < 32 && !known.has(target); round++) {
    let progress = false;
    // Direct evaluations first, then inversions, so the simplest route wins.
    for (const pass of ["forward", "invert"] as const) {
      for (const r of relations) {
        const unknown = r.vars.filter((k) => !known.has(k));
        const uniq = [...new Set(unknown)];
        if (uniq.length !== 1) continue;
        const k = uniq[0]!;
        const forward = k === r.defines;
        if ((pass === "forward") !== forward) continue;
        const values = vals();
        const v = vars.get(k)!;
        let si: number | undefined;
        if (forward) si = evalAt(r.node, values);
        else si = invert(r, k, values, v);
        if (si === undefined || !Number.isFinite(si)) continue;
        if (si < v.lo - 1e-12 || si > v.hi + 1e-12) continue;
        known.set(k, {
          key: k,
          si,
          relation: r,
          inverted: !forward,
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
  return known;
}

/** Unique root of defines − expr = 0 for the unknown, within its domain. */
function invert(
  r: Relation,
  key: string,
  values: ReadonlyMap<string, number>,
  v: Var,
): number | undefined {
  const id = nodeIdOf(key);
  const lhs = values.get(nodeIdOf(r.defines));
  if (lhs === undefined) return undefined;
  const eq = substitute(
    { kind: "bin", op: "-", left: { kind: "num", value: lhs }, right: r.node },
    values,
  );
  if ([...freeVariables(eq)].some((x) => x !== id)) return undefined;
  const lo = Number.isFinite(v.lo) ? v.lo : -1e6;
  const hi = Number.isFinite(v.hi) ? v.hi : 1e6;
  const res = cas.solve(printExpression(eq), id, [lo, hi]);
  if (!res.ok) return undefined;
  const inDomain = res.value.roots.filter((t) => t >= v.lo - 1e-12 && t <= v.hi + 1e-12);
  // A scan (non-polynomial) over an unbounded domain may miss roots: only trust bounded scans.
  if (!res.value.complete && !(Number.isFinite(v.lo) && Number.isFinite(v.hi))) return undefined;
  return inDomain.length === 1 ? inDomain[0] : undefined;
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
  const { vars, relations } = buildCatalogue(kb.formulas);
  const { fixed, slots } = bindQuantities(input.stem, input.quantities, vars);
  const fixedKeys = new Set(fixed.map((g) => g.key));
  const targets = targetCandidates(input.stem, input.target, vars, fixedKeys);
  if (!targets.length)
    return abstain(
      "target_not_in_library",
      `no library quantity matches "${input.target.description.slice(0, 80)}"`,
    );

  const readings = product(slots.map((s) => s.options));
  if (readings.length * targets.length > MAX_READINGS)
    return abstain(
      "too_many_readings",
      `${readings.length * targets.length} readings of the quantities`,
    );

  type Found = { known: Map<string, Derived>; target: string; steps: number };
  const found: Found[] = [];
  let conflicts = 0;
  for (const reading of readings) {
    const givens = [
      ...fixed,
      ...reading.map((v, i) => ({
        key: v.key,
        si: slots[i]!.si,
        note: `given: ${slots[i]!.text}`,
      })),
    ];
    for (const t of targets) {
      if (givens.some((g) => g.key === t.key)) continue;
      const known = chain(givens, vars, relations, kb.constants, t.key);
      if (!known) {
        conflicts++;
        continue;
      }
      if (!known.has(t.key)) continue;
      const steps = [...known.values()].filter((d) => d.relation).length;
      found.push({ known, target: t.key, steps });
    }
  }
  if (!found.length) {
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
  if (problems.length) throw new Error(`EIE-03 built an invalid graph: ${problems[0]!.message}`);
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
