/**
 * EIE-04 verifier: judges an EIE-03 SolutionGraph without trusting it.
 *
 * Checks (each reported with its outcome):
 *   recompute_independent  every node re-evaluated with EIE-04's own evaluator
 *                          (./evaluate.ts, no code shared with the solver);
 *                          constants re-read from the Knowledge Layer; formula
 *                          nodes solved for an input re-solved by an
 *                          independent root scan (unique root in the domain)
 *   back_substitution      every formula node's values put into the Knowledge
 *                          Layer formula itself (not the graph's copy of it)
 *   dimensional_analysis   every variable of a formula step carries the unit
 *                          (dimension and scale) the formula requires; the
 *                          answer keeps its unit; compute and lookup steps are
 *                          not unit-checked and keep a graph unverified
 *   validity_conditions    formula domains hold; no speed reaches c
 *   given_provenance       every given value is a quantity read from the
 *                          question with the same dimension, or a zero stated
 *                          in words EIE-04 itself recognises ("from rest",
 *                          "comes to rest"); every stated quantity is used
 *   target_match           EIE-04's own coarse reading of what is asked fits
 *                          the answer node better than any other step
 *
 * Verdict: "verified" only when recompute, back-substitution, dimensions,
 * given provenance and target match all pass and nothing fails; "refuted" when any check
 * fails; otherwise "unverified". A sign the solver inferred from wording (a
 * deceleration) cannot be confirmed here, so such graphs stay unverified.
 *
 * What this cannot see: whether the solver read the question right when the
 * reading is internally consistent (a value bound to the wrong variable, the
 * wrong quantity asked for). The mutation harness measures that limit.
 */
import { solutionHash, validateGraph } from "../qr/invariants.ts";
import type { Check, Quantity, SolutionGraph, SolutionNode, Target, Verdict } from "../qr/types.ts";
import { parseUnit, sameDimension } from "../units.ts";
import { evalVerifierExpr, namesIn, VerifierExprError } from "./evaluate.ts";
import { scanRoots } from "./roots.ts";

export const VERIFIER_VERSION = "eie-04/10";

export type VerifierFormula = {
  readonly id: string;
  readonly subject: string;
  readonly defines: string;
  readonly expr: string;
  readonly variables: readonly {
    readonly symbol: string;
    readonly unit: string;
    readonly meaning?: string;
  }[];
  readonly domains?: Readonly<Record<string, readonly [number | null, number | null]>>;
};

export type VerifierConstant = {
  readonly id: string;
  readonly symbol?: string;
  readonly name?: string;
  readonly value: number;
  readonly unit: string;
};

export type VerifierKnowledge = {
  readonly formulas: readonly VerifierFormula[];
  readonly constants: readonly VerifierConstant[];
};

export type VerifyInput = {
  readonly graph: SolutionGraph;
  readonly stem: string;
  readonly quantities: readonly Quantity[];
  readonly target?: Target;
};

const REL = 1e-9;
const SPEED_OF_LIGHT = 299792458;

/**
 * Formulas added in P1-M8. Seven independent reviews each found new natural
 * wording where a graph using them was verified with a wrong value (whose mass,
 * which radius, which body does the work…). Until a human-reviewed held-out
 * evaluation clears them, a graph that uses any of them is never verified: the
 * solver may answer, but the answer is not shown as correct. The contextual
 * rules for them stay, for when they are cleared.
 */
const NOT_YET_CLEARED: ReadonlySet<string> = new Set([
  "phy.energy.potential_gravity",
  "phy.energy.work_constant_force",
  "phy.energy.average_power",
  "phy.momentum.linear",
  "phy.grav.surface_g",
  "phy.circ.centripetal_acceleration",
  "phy.circ.centripetal_force",
  "phy.shm.spring_period",
  "phy.shm.pendulum_period",
  "phy.wave.speed",
  "phy.elec.power",
  "phy.cap.charge",
  "phy.dual.photon_energy",
  "phy.dual.de_broglie",
  "che.mole.particles",
  "che.sol.molality",
  "che.kin.first_order_half_life",
  "mat.ap.nth_term",
  "mat.ap.sum",
]);
const close = (a: number, b: number, rel = REL) =>
  Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300) ||
  (a === 0 && Math.abs(b) < 1e-300) ||
  (b === 0 && Math.abs(a) < 1e-300);

const prefix = (subject: string) => (subject === "mathematics" ? "mat" : "sci");

/**
 * Whether the question's own wording contradicts binding a stated value to
 * this node: EIE-01 gave the quantity a different symbol ("b = -7" bound to
 * a), or "from X to Y" puts X as the final or Y as the initial velocity.
 * Only contradictions are reported; agreement is not inferred.
 */
/**
 * Doubt (never a failure) that a stated speed is the launch speed: the
 * sentence holding it also speaks of a horizontal speed or component, or of
 * the top of the path. A reading cue is not proof of a wrong answer, so this
 * keeps the graph unverified rather than refuting it.
 */
function launchSpeedDoubt(matches: readonly Quantity[], stem: string): string | null {
  // Sentences end at "." or "?" followed by a space or the end, never at a decimal point.
  const sentence = (q: Quantity): readonly [string, string] => {
    let a = 0;
    for (const m of stem.slice(0, q.span[0]).matchAll(/[.?](?=\s|$)/g)) a = m.index + 1;
    const rest = stem.slice(q.span[1]).search(/[.?](?=\s|$)/);
    return [
      stem.slice(a, q.span[0]),
      stem.slice(q.span[1], rest < 0 ? stem.length : q.span[1] + rest),
    ];
  };
  const doubt = matches.every((q) => {
    const [pre, post] = sentence(q);
    // An angle's reference ("30° above the horizontal") and level ground are not a component.
    const strip = (t: string) =>
      t
        .replace(
          /(?:°|\bdeg\w*|\brad\w*)\s*(?:above|below|to|with|from)\s+the\s+horizontal\b(?!\s+(?:speed|velocity|component))/gi,
          " ",
        )
        .replace(/\bhorizontal\s+(?:range|ground|level|surface|plane|floor)\b/gi, " ");
    const t = strip(`${pre} ${post}`);
    if (/\bhorizontal\w*|\bcomponent\b/i.test(t)) return true;
    const launched =
      /\b(?:launched|projected|thrown|fired)\b/i.test(pre) &&
      !/\b(?:its|is|has|was)\b/i.test(
        pre.slice(pre.search(/\b(?:launched|projected|thrown|fired)\b/i)),
      );
    if (/\bat\s+(?:its\s+|the\s+)?(?:maximum\s+height|top|highest|peak)/i.test(t)) return true;
    return !launched && /\bmaximum\s+height\b|\btop\b|\bhighest\b|\bpeak\b/i.test(t);
  });
  if (doubt)
    return "the sentence giving this speed may make it a component or the speed at the top";
  if (
    /\b(?:speed|velocity)\s+at\s+(?:its\s+|the\s+)?(?:maximum\s+height|top|highest\s+point|peak)/i.test(
      stem,
    )
  )
    return "the question gives a speed at the top of the path";
  return null;
}

function bindingProblem(nodeId: string, matches: readonly Quantity[], stem: string): string | null {
  const before = (q: Quantity) => stem.slice(Math.max(0, q.span[0] - 12), q.span[0]);
  if (
    nodeId === "sci_u" &&
    matches.every(
      (q) => /\bto\s*$/i.test(before(q)) && !/\b(?:equal|set|close)\s+to\s*$/i.test(before(q)),
    )
  )
    return "the question gives this value after 'to': a final, not an initial, velocity";
  if (nodeId === "sci_v" && matches.every((q) => /\bfrom\s*$/i.test(before(q))))
    return "the question gives this value after 'from': an initial, not a final, velocity";
  if (
    nodeId === "sci_theta" &&
    matches.every((q) =>
      ANGLE_REFERENCE.test(stem.slice(Math.max(0, q.span[0] - 25), q.span[1] + 40)),
    )
  )
    return "the angle is measured from the vertical or below the horizontal, not above the horizontal";
  return null;
}

/**
 * The only constants a formula variable may stand for under another symbol.
 * Exact symbols otherwise: an electron's mass is never "a mass" (m).
 */
const CONSTANT_FOR: Readonly<Record<string, string>> = { g: "g_n" };

/** An angle measured from the vertical, or below the horizontal: not θ above the horizontal. */
const ANGLE_REFERENCE =
  /\bvertical\w*|\bbelow\b|\bdepression\b|\bdownward\w*|\bnormal\b|\bdown\b|\by[\s-]*axis\b|\bupward\s+direction\b|\bincline\w*|\bslope\b/i;

/**
 * Wording that changes what a formula computes, or adds a part a single
 * formula chain does not cover. EIE-04 cannot tell whether the solver dealt
 * with it, so a graph for such a question is never verified. Deliberately
 * broad: the cost is coverage, never a wrong "verified".
 */
const SCOPE_CUES: readonly (readonly [RegExp, string])[] = [
  [
    /\btotal\b|\baltogether\b|\bthen\b|\bafter\s+(?:it\s+)?reach\w*|\bafterwards?\b|\bnext\b/i,
    "a second phase or a total",
  ],
  [
    /\bmaximum\s+range\b|\bhighest\s+point\b|\btop\s+of\s+(?:its|the)\s+(?:path|flight|trajectory)\b|\bapex\b/i,
    "a special point or an optimum",
  ],
  [
    /\bincline\w*|\bslope\b|\bramp\b|\bcliff\b|\btower\b|\bbuilding\b|\btop\s+of\b|\bhill\b/i,
    "a launch or landing that is not level ground",
  ],
  [
    /\bnew\b|\bdoubled?\b|\bhalved?\b|\btripled?\b|\bif\s+(?:its|the)\b[^.?]*\b(?:is|are|were)\s+(?:increased|decreased|reduced|changed|made)\b/i,
    "a changed condition",
  ],
  [
    /\b(?:from|at)\s+a\s+height\b|\babove\s+(?:its|the)\s+surface\b|\bdepth\b/i,
    "a point away from the surface",
  ],
  [
    /\beach\b|\bseries\b|\bparallel\b|\bcombination\b|\bequivalent\b/i,
    "several equal or combined parts",
  ],
  [/\bfriction\w*|\bdrag\b|\bair\s+resistance\b/i, "another force"],
];
/** Vertical motion: with a force in the graph, gravity may act and be left out. */
const GRAVITY_CUE =
  /\blift\w*|\bhoist\w*|\braise[sd]?\b|\bpull\w*\s+up|\bvertical\w*|\bupwards?\b|\bup\b|\bdown\w*|\bhang\w*|\bsuspend\w*|\brope\b|\bstring\b|\bcable\b|\belevator\b/i;
/**
 * The closed vocabulary of a question EIE-04 may verify: once the stated
 * quantities are removed, every word left must be one of these. Anything
 * else ("average", "half", "peak", "atoms", "diameter", "opposite",
 * "earlier", a unit like "cm" or "dyne") may change what is asked, and
 * EIE-04 cannot tell whether the solver allowed for it. An allowlist, not
 * a denylist: a new paraphrase costs coverage, never a wrong "verified".
 * Taken from the development sets' wording, with every word that can
 * change the physics left out.
 */
const PLAIN_WORDS = new Set(
  `a an the of is are was be it its his her she he this that there which what how find calculate
  determine compute give gives given in on at to from by with for and when if will does do has have
  through across along
  accelerate accelerates accelerated acceleration uniform uniformly moving moves travelling
  starts starting rest comes brought reaches reached attains speeds speed velocity final initial
  initially retardation decelerates deceleration brakes braking slows down up
  distance displacement cover covers covered covering travelled travels far long time take takes
  taking taken
  force net acts applies applied exerts experiences mass body object block ball box car bus truck
  train bike scooter cyclist runner sprinter trolley stone particle projectile bullet
  kinetic energy work done
  projected launched launch fired thrown angle horizontal above range height maximum flight
  escape planet earth moon radius satellite orbits orbital period
  gas ideal occupies pressure volume temperature moles number molecules amount kept held
  solution dissolved containing present substance molarity molar water
  current flows carries resistance resistor potential difference wire battery connected
  δg δh δs process reaction
  de broglie wavelength electron
  needed required many drives run runs after radians
  cotwo methane glucose urea nacl naoh hcl`.split(/\s+/),
);

/**
 * Words the P1-M8 formulas need. They are plain only in a graph that uses a
 * P1-M8 formula, and such a graph is not verified until the formula is cleared
 * (ADR-032). Plain everywhere, they let wrong answers with older formulas
 * through ("raised by 300 K" read as T, an arc read as a displacement on a
 * circle, current in an RC circuit): the final P1-M8 review.
 */
const P1M8_WORDS: ReadonlySet<string> = new Set(
  `momentum power raised potential gravityaccel surface circle centripetal oscillation length
  springconstant simplependulum wave sound frequency photon capacitor capacitance charged charge
  firstorder rateconstant halflife molality alongmotion solvent`.split(/\s+/),
);

/**
 * Things a question can be about. Two different ones in one stem ("a moon
 * … orbits a planet", "a ball and a box", "a wire and a resistor") leave
 * open which one the answer belongs to, so the graph is never verified.
 * A battery may sit beside one conductor; substances count the same way.
 */
const THINGS = new Set(
  `ball box car bus truck train bike scooter cyclist runner sprinter trolley stone particle
  projectile bullet block planet earth moon satellite resistor wire electron
  cotwo methane glucose urea nacl naoh hcl water body object wave photon capacitor
  simplependulum`.split(/\s+/),
);

/** Kinds whose sign is part of the answer (a deceleration, ΔG); others are magnitudes. */
const SIGNED_KINDS = new Set([
  "acceleration",
  "velocity",
  "gibbs",
  "displacement",
  "pd",
  "root",
  "angle",
]);
/** Ask words: two or more mean a multi-part question. */
const ASK_WORD =
  /\b(?:find|calculate|determine|compute|estimate|what\s+(?:is|are|will)|how\s+(?:much|long|far|high|many|fast))\b/gi;

/** Positive wording for an initial and a final velocity just before the value. */
const INITIAL_CUE =
  /\b(?:from|initial\w*|initially|moving\s+at|travell?ing\s+at|starts?\s+(?:at|with)|launched\s+at)\s*(?:a\s+)?(?:velocity|speed)?\s*(?:of\s+)?$/i;
const FINAL_CUE =
  /\b(?:to|final\w*|finally|reaches|reached|attains?|attained|becomes|became|later|increases\s+to|decreases\s+to)\b[^.;]{0,24}$/i;

/** The dimension of a quantity as EIE-01 wrote it ("degC" and "%" included). */
function quantityDim(q: Quantity) {
  if (q.unit === "degC") return [0, 0, 0, 0, 1, 0, 0] as const;
  if (q.unit === "%") return [0, 0, 0, 0, 0, 0, 0] as const;
  return unitOf(q.unit)?.dim;
}

/** Zeros that may be stated in words, recognised by EIE-04's own patterns. */
const WORD_ZEROS: Readonly<Record<string, RegExp>> = {
  sci_u: /\b(?:from|at)\s+rest\b|\binitially\s+(?:at\s+)?rest\b/i,
  // "stops" only as a verb of the moving body ("and stops", "to stop"), never "a bus stop".
  sci_v:
    /\b(?:comes?|came|coming|brought|bring\w*)\s+to\s+(?:a\s+)?(?:rest|stop|halt)\b|\b(?:to|and|then|finally|it)\s+stops?\b|\b(?:it|and)\s+stopped\b/i,
};

type Outcome = Check["outcome"];

/**
 * EIE-04's own reading of what is asked, by quantity kind. Written for the
 * verifier and deliberately coarse; it shares nothing with the solver's
 * target binding. [pattern in the question's target, pattern in a variable's meaning]
 */
type Kinds = Readonly<Record<string, readonly [RegExp, RegExp]>>;
const OLDER_KINDS: Kinds = {
  time: [/\btime\b|how long|\btakes?\b/, /\btime\b/],
  displacement: [
    /distance|how far|\bfar\b|\bfalls?\b|\bruns?\b|\bcover|displacement|travel/,
    /displacement/,
  ],
  height: [/height/, /height/],
  range: [/\brange\b/, /\brange\b/],
  velocity: [/velocity|speed/, /velocity|speed/],
  acceleration: [/accelerat|retard|decelerat/, /acceleration/],
  force: [/\bforce\b/, /\bforce\b/],
  kinetic: [/kinetic/, /kinetic/],
  gibbs: [/δg|gibbs|free energy|\bdg\b/, /gibbs/],
  pd: [/potential difference|voltage/, /potential difference/],
  current: [/\bcurrent\b/, /\bcurrent\b/],
  resistance: [/resistance/, /resistance/],
  pressure: [/pressure/, /pressure/],
  volume: [/volume/, /volume/],
  temperature: [/temperature/, /temperature/],
  amount: [/\bmoles?\b|amount/, /\bamount\b/],
  molarity: [/molarity|concentration/, /molarity/],
  molarMass: [/molar mass/, /molar mass/],
  mass: [/(?<!molar )\bmass\b/, /(?<!molar )\bmass\b/],
  root: [/\broot\b/, /\broot\b/],
  angle: [/\bangle\b/, /\bangle\b/],
  escape: [/escape/, /escape/],
};
/**
 * Kinds for the P1-M8 formulas. Each kind names one quantity; meanings are the formula
 * variables'. Used only when the graph uses a P1-M8 formula, so that graphs built from
 * older formulas are read exactly as before ("energy" must not match "kinetic energy").
 */
const P1M8_KINDS: Kinds = {
  energy: [/\benergy\b/, /\benergy\b/],
  work: [/\bwork\b/, /\bwork done\b/],
  power: [/\bpower\b/, /\bpower\b/],
  momentum: [/momentum/, /momentum/],
  period: [/\bperiod\b/, /\bperiod\b/],
  frequency: [/frequency/, /frequency/],
  wavelength: [/wavelength/, /wavelength/],
  charge: [/\bcharge\b/, /\bcharge\b/],
  halfLife: [/halflife/, /half-life/],
  molality: [/molality/, /molality/],
  particles: [/particlecount/, /number of molecules/],
};
const ALL_KINDS: Kinds = { ...OLDER_KINDS, ...P1M8_KINDS };

/** Kinds named in the head of the target ("kinetic energy of a 2 kg ball …" → kinetic). */
function askedTags(desc: string, kinds: Kinds): Set<string> {
  const strip = desc.replace(/^(?:at |what |which |the |find |how much )+/, "");
  const head =
    strip.split(
      /\s(?:of|on|across|after|at|from|in|to|for|with|needed|required|through|by|given)\s|\(|\d/,
    )[0] ?? "";
  const tags = (s: string) =>
    new Set(
      Object.entries(kinds)
        .filter(([, [q]]) => q.test(s))
        .map(([k]) => k),
    );
  const h = tags(head);
  return h.size ? h : tags(strip);
}

/** True when the head names no kind, so askedTags fell back to the whole description. */
function askedFromWholeDescription(desc: string, kinds: Kinds): boolean {
  const strip = desc.replace(/^(?:at |what |which |the |find |how much )+/, "");
  const head =
    strip.split(
      /\s(?:of|on|across|after|at|from|in|to|for|with|needed|required|through|by|given)\s|\(|\d/,
    )[0] ?? "";
  return !Object.values(kinds).some(([q]) => q.test(head));
}

function meaningTags(meaning: string, kinds: Kinds): Set<string> {
  const m = meaning.toLowerCase();
  return new Set(
    Object.entries(kinds)
      .filter(([, [, v]]) => v.test(m))
      .map(([k]) => k),
  );
}
const worst = (os: readonly Outcome[]): Outcome =>
  os.includes("fail")
    ? "fail"
    : os.includes("inconclusive") || !os.length
      ? "inconclusive"
      : "pass";

function unitOf(u: string | undefined) {
  if (u === undefined) return undefined;
  try {
    return parseUnit(u);
  } catch {
    return undefined;
  }
}

export function verifySolution(input: VerifyInput, kb: VerifierKnowledge): Verdict {
  const { graph } = input;
  const checks: Check[] = [];
  const verdict = (status: Verdict["status"]): Verdict => ({
    status,
    checks,
    by: "EIE-04",
    version: VERIFIER_VERSION,
    solutionHash: solutionHash(graph),
  });

  const problems = validateGraph(graph);
  if (problems.length) {
    checks.push({
      method: "recompute_independent",
      outcome: "fail",
      detail: `malformed graph: ${problems.map((p) => p.message).join("; ")}`.slice(0, 500),
    });
    return verdict("refuted");
  }

  const formulas = new Map(kb.formulas.map((f) => [f.id, f]));
  const constants = new Map(kb.constants.map((c) => [c.id, c]));
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));

  /** The formula variable each node of a formula step stands for: node id = <prefix>_<symbol>. */
  function bindings(n: SolutionNode, f: VerifierFormula) {
    const own = `${prefix(f.subject)}_${n.expr !== undefined ? f.defines : ""}`;
    const isVar = f.variables.some((v) => `${prefix(f.subject)}_${v.symbol}` === n.id);
    // With an expr the node is the variable the formula defines; with an
    // equation it is one of the formula's other variables, solved for.
    if (
      n.expr !== undefined ? n.id !== own : !isVar || n.id === `${prefix(f.subject)}_${f.defines}`
    )
      return undefined;
    const allowed = new Set([n.id, ...n.inputs]);
    const map = new Map<string, SolutionNode>();
    for (const v of f.variables) {
      const id = `${prefix(f.subject)}_${v.symbol}`;
      const node = byId.get(id);
      if (!node || !allowed.has(id)) return undefined;
      map.set(v.symbol, node);
    }
    return map;
  }

  // ------------------------------------------------------ recompute_independent
  {
    const values = new Map<string, number>();
    const notes: string[] = [];
    const outs: Outcome[] = [];
    for (const n of graph.nodes) {
      const fail = (why: string) => {
        outs.push("fail");
        notes.push(`${n.id}: ${why}`);
      };
      if (n.inputs.some((i) => !values.has(i))) {
        fail("uses a node that is not computed before it");
        continue;
      }
      if (n.kind === "given") {
        if (n.value === undefined) fail("given without a value");
        else values.set(n.id, n.value);
        continue;
      }
      if (n.kind === "constant") {
        const c = n.ref ? constants.get(n.ref) : undefined;
        const sym = n.id.replace(/^(?:sci|mat)_/, "");
        if (!c) fail(`constant ${n.ref ?? "(no ref)"} is not in the Knowledge Layer`);
        else if (c.symbol !== undefined && c.symbol !== sym && CONSTANT_FOR[sym] !== c.symbol)
          fail(`${c.id} (${c.symbol}) is used as ${sym}`);
        else if (n.value === undefined || !close(n.value, c.value, 1e-12))
          fail(`value ${n.value} differs from ${c.id} = ${c.value}`);
        else values.set(n.id, c.value);
        continue;
      }
      if (n.kind === "lookup") {
        outs.push("inconclusive");
        notes.push(`${n.id}: lookups are not re-checked in eie-04`);
        if (n.value !== undefined) values.set(n.id, n.value);
        continue;
      }
      const scope = new Map(n.inputs.map((i) => [i, values.get(i)!]));
      try {
        if (n.expr !== undefined) {
          const extra = [...namesIn(n.expr)].filter((x) => !scope.has(x));
          if (extra.length) {
            fail(`expression reads ${extra.join(", ")}, not among its inputs`);
            continue;
          }
          let v = evalVerifierExpr(n.expr, scope);
          // An answer may be reported in another unit of the same dimension (km/h for m/s).
          if (n.kind === "answer") {
            const from = unitOf(byId.get(n.inputs[0] ?? "")?.unit);
            const to = unitOf(n.unit);
            if (from && to && sameDimension(from.dim, to.dim)) v = (v * from.scale) / to.scale;
          }
          if (n.value === undefined || !close(v, n.value))
            fail(`recomputed ${v}, graph says ${n.value}`);
          values.set(n.id, v);
        } else if (n.equation !== undefined) {
          const extra = [...namesIn(n.equation)].filter((x) => !scope.has(x) && x !== n.id);
          if (extra.length) {
            fail(`equation reads ${extra.join(", ")}, not among its inputs`);
            continue;
          }
          const f = n.ref ? formulas.get(n.ref) : undefined;
          const sym = f?.variables.find((v) => `${prefix(f.subject)}_${v.symbol}` === n.id)?.symbol;
          const [lo, hi] = (sym && f?.domains?.[sym]) || [null, null];
          const g = (x: number) => evalVerifierExpr(n.equation!, new Map([...scope, [n.id, x]]));
          const scan = scanRoots(g, lo ?? -Infinity, hi ?? Infinity);
          if (
            scan.roots.length === 1 &&
            n.value !== undefined &&
            close(scan.roots[0]!, n.value, 1e-7)
          ) {
            values.set(n.id, n.value);
            if (scan.uncertain) {
              outs.push("inconclusive");
              notes.push(`${n.id}: the root scan met points it could not evaluate`);
            }
          } else if (scan.roots.length === 0) {
            outs.push("inconclusive");
            notes.push(`${n.id}: no sign change found in the domain`);
            if (n.value !== undefined) values.set(n.id, n.value);
          } else if (n.value !== undefined && scan.roots.some((r) => close(r, n.value!, 1e-7))) {
            // The value is a root but not the only one (u from v = √(u² + 2as)):
            // which one is meant is a reading question, not an error.
            outs.push("inconclusive");
            notes.push(
              `${n.id}: ${scan.roots.length} roots in the domain; the value is one of them`,
            );
            values.set(n.id, n.value);
          } else {
            fail(
              `roots in the domain: ${scan.roots.slice(0, 4).join(", ")}; graph says ${n.value}`,
            );
            if (n.value !== undefined) values.set(n.id, n.value);
          }
        } else fail("no expression or equation");
      } catch (e) {
        fail(e instanceof VerifierExprError ? e.message : "could not evaluate");
      }
    }
    const outcome = worst(outs.length ? outs : ["pass"]);
    checks.push({
      method: "recompute_independent",
      outcome,
      detail: (outcome === "pass"
        ? `all ${graph.nodes.length} nodes recomputed with EIE-04's evaluator`
        : notes.join("; ")
      ).slice(0, 500),
    });
  }

  // ---------------------------------------------------------- back_substitution
  {
    const outs: Outcome[] = [];
    const notes: string[] = [];
    for (const n of graph.nodes) {
      if (n.kind === "answer") {
        const src = n.inputs.length === 1 ? byId.get(n.inputs[0]!) : undefined;
        // In SI: an answer asked in km/h reports a node computed in m/s.
        const ua = unitOf(n.unit);
        const us = unitOf(src?.unit);
        if (
          !src ||
          src.value === undefined ||
          n.value === undefined ||
          !ua ||
          !us ||
          !close(src.value * us.scale, n.value * ua.scale)
        ) {
          outs.push("fail");
          notes.push(`${n.id}: answer value differs from the node it reports`);
        }
        continue;
      }
      if (n.kind !== "formula") continue;
      const f = n.ref ? formulas.get(n.ref) : undefined;
      if (!f) {
        outs.push("fail");
        notes.push(`${n.id}: formula ${n.ref ?? "(no ref)"} is not in the Knowledge Layer`);
        continue;
      }
      const map = bindings(n, f);
      if (!map) {
        outs.push("fail");
        notes.push(`${n.id}: ${f.id}'s variables are not this node and its inputs`);
        continue;
      }
      const lhsNode = map.get(f.defines);
      const scope = new Map([...map].map(([s, node]) => [s, node.value ?? NaN]));
      try {
        const rhs = evalVerifierExpr(f.expr, scope);
        const lhs = lhsNode?.value;
        if (lhs === undefined || !close(lhs, rhs, 1e-8)) {
          outs.push("fail");
          notes.push(`${n.id}: ${f.defines} = ${lhs} but ${f.expr} = ${rhs}`);
        } else outs.push("pass");
      } catch (e) {
        outs.push("fail");
        notes.push(`${n.id}: ${e instanceof Error ? e.message : "could not evaluate"}`);
      }
    }
    const formulaCount = graph.nodes.filter((n) => n.kind === "formula").length;
    const outcome = formulaCount ? worst(outs) : outs.includes("fail") ? "fail" : "inconclusive";
    checks.push({
      method: "back_substitution",
      outcome,
      detail: (outcome === "pass"
        ? `${formulaCount} formula step(s) satisfy the Knowledge Layer formulas`
        : notes.join("; ") || "no formula step to substitute into"
      ).slice(0, 500),
    });
  }

  // ------------------------------------------------------- dimensional_analysis
  {
    const outs: Outcome[] = [];
    const notes: string[] = [];
    for (const n of graph.nodes) {
      if (n.kind === "answer") {
        const src = byId.get(n.inputs[0] ?? "");
        const a = unitOf(n.unit);
        const b = unitOf(src?.unit);
        if (!a || !b || !sameDimension(a.dim, b.dim)) {
          outs.push("fail");
          notes.push(`${n.id}: unit ${n.unit} is not that of ${src?.id} (${src?.unit})`);
        }
        const t = unitOf(input.target?.unit);
        if (t && a && !sameDimension(t.dim, a.dim)) {
          outs.push("fail");
          notes.push(`answer unit ${n.unit} does not match the asked unit ${input.target?.unit}`);
        } else if (input.target?.unit && (!t || !a || !close(t.scale, a.scale, 1e-12))) {
          // "Find it in °C" answered in K, or "in dyne" in N: right number, wrong unit shown.
          outs.push("inconclusive");
          notes.push(`answer unit ${n.unit} is not the asked unit ${input.target.unit}`);
        }
        continue;
      }
      if (n.kind === "constant") {
        const c = n.ref ? constants.get(n.ref) : undefined;
        const a = unitOf(n.unit);
        const b = unitOf(c?.unit);
        if (!a || !b || !sameDimension(a.dim, b.dim) || !close(a.scale, b.scale, 1e-12)) {
          outs.push("fail");
          notes.push(`${n.id}: unit ${n.unit} is not the constant's ${c?.unit}`);
        }
        continue;
      }
      if (n.kind === "compute" || n.kind === "lookup") {
        outs.push("inconclusive");
        notes.push(`${n.id}: units of ${n.kind} steps are not checked in eie-04`);
        continue;
      }
      if (n.kind !== "formula") continue;
      const f = n.ref ? formulas.get(n.ref) : undefined;
      const map = f && bindings(n, f);
      if (!f || !map) continue; // reported by back_substitution
      for (const v of f.variables) {
        const node = map.get(v.symbol)!;
        const a = unitOf(node.unit);
        const b = unitOf(v.unit);
        if (!a || !b) {
          outs.push("inconclusive");
          notes.push(`${node.id}: unit ${node.unit ?? "(none)"} not readable`);
        } else if (!sameDimension(a.dim, b.dim) || !close(a.scale, b.scale, 1e-12)) {
          outs.push("fail");
          notes.push(`${node.id}: unit ${node.unit}, but ${f.id} needs ${v.symbol} in ${v.unit}`);
        } else outs.push("pass");
      }
    }
    const outcome = worst(outs);
    checks.push({
      method: "dimensional_analysis",
      outcome,
      detail: (outcome === "pass"
        ? "every formula variable and the answer carry the expected unit"
        : notes.join("; ") || "no formula step to check"
      ).slice(0, 500),
    });
  }

  // -------------------------------------------------------- validity_conditions
  {
    const outs: Outcome[] = [];
    const notes: string[] = [];
    for (const n of graph.nodes) {
      const u = unitOf(n.unit);
      const speed =
        u && n.value !== undefined && sameDimension(u.dim, [1, 0, -1, 0, 0, 0, 0])
          ? Math.abs(n.value * u.scale)
          : 0;
      // A body never reaches c: a failure. Only a wave speed (f λ for light, with c and
      // data rounded to two figures) may come out a little above c: within 5 % it is
      // inconclusive.
      const waveSpeed = graph.nodes.some((g) => g.ref === "phy.wave.speed");
      if (speed >= SPEED_OF_LIGHT && (!waveSpeed || speed > SPEED_OF_LIGHT * 1.05)) {
        outs.push("fail");
        notes.push(`${n.id}: speed ${n.value} m/s is not below c`);
      } else if (speed >= SPEED_OF_LIGHT) {
        outs.push("inconclusive");
        notes.push(`${n.id}: speed ${n.value} m/s is c to within the rounding of c`);
      }
      if (n.kind !== "formula") continue;
      const f = n.ref ? formulas.get(n.ref) : undefined;
      const map = f && bindings(n, f);
      if (!f || !map) continue;
      for (const [sym, [lo, hi]] of Object.entries(f.domains ?? {})) {
        const v = map.get(sym)?.value;
        if (v === undefined) continue;
        if ((lo !== null && v < lo) || (hi !== null && v > hi)) {
          outs.push("fail");
          notes.push(`${n.id}: ${sym} = ${v} is outside ${f.id}'s domain [${lo}, ${hi}]`);
        } else outs.push("pass");
      }
    }
    const outcome = outs.includes("fail") ? "fail" : outs.length ? "pass" : "inconclusive";
    checks.push({
      method: "validity_conditions",
      outcome,
      detail: (outcome === "pass"
        ? "every value lies in its formula's domain"
        : notes.join("; ") || "no domain to check"
      ).slice(0, 500),
    });
  }

  // ----------------------------------------------------------- given_provenance
  {
    const outs: Outcome[] = [];
    const notes: string[] = [];
    const usable = input.quantities.filter((q) => Number.isFinite(q.si));
    const statedValue = (id: string) => {
      const n = byId.get(id);
      return n?.kind === "given" && n.value !== undefined && n.value !== 0;
    };
    const statedBoth = statedValue("sci_u") && statedValue("sci_v");
    for (const n of graph.nodes) {
      if (n.kind !== "given" || n.value === undefined) continue;
      // The solver says no word placed this value (P1-M8 locality pruning): its role is
      // a guess, so the graph is never verified. Kept literal: no code shared with EIE-03.
      if (/chosen by fit with one formula/.test(n.note ?? "")) {
        outs.push("inconclusive");
        notes.push(`${n.id}: the question does not say what this value is`);
        continue;
      }
      // Graph values are in the node's unit (a volume of solution in L); compare in SI.
      const scale = unitOf(n.unit)?.scale ?? 1;
      const v = n.value * scale;
      const dim = unitOf(n.unit)?.dim;
      // Same number AND same kind of quantity: "3 s" can never be bound as 3 m/s.
      const sameKind = (q: Quantity) => {
        const qd = quantityDim(q);
        return !!dim && !!qd && sameDimension(dim, qd);
      };
      const matches = usable.filter((q) => close(q.si, v) && sameKind(q));
      if (matches.length) {
        const why = bindingProblem(n.id, matches, input.stem);
        const sym = n.id.replace(/^(?:sci|mat)_/, "").toLowerCase();
        const symbolOk = (q: Quantity) =>
          q.symbol === undefined ||
          q.symbol.toLowerCase() === sym ||
          sym.startsWith(`${q.symbol.toLowerCase()}_`);
        const doubt = n.id === "sci_u" && !why ? launchSpeedDoubt(matches, input.stem) : null;
        if (doubt) {
          outs.push("inconclusive");
          notes.push(`${n.id}: ${doubt}`);
        } else if (!why && !matches.some(symbolOk)) {
          // "d = 100 m" for a displacement s: a usual symbol the library does not use.
          outs.push("inconclusive");
          notes.push(
            `${n.id}: the question names this value ${matches.map((q) => q.symbol).join("/")}`,
          );
        } else if (why) {
          outs.push("fail");
          notes.push(`${n.id}: ${why}`);
        } else if (
          (n.id === "sci_u" || n.id === "sci_v") &&
          statedBoth &&
          !matches.some((q) =>
            (n.id === "sci_u" ? INITIAL_CUE : FINAL_CUE).test(
              input.stem.slice(Math.max(0, q.span[0] - 40), q.span[0]),
            ),
          )
        ) {
          // Both ends of the motion stated: which is which must be said in words.
          outs.push("inconclusive");
          notes.push(
            `${n.id}: nothing in the wording marks ${v} as the ${n.id === "sci_u" ? "initial" : "final"} velocity`,
          );
        } else outs.push("pass");
        continue;
      }
      if (v === 0 && WORD_ZEROS[n.id]?.test(input.stem)) {
        outs.push("pass");
        continue;
      }
      if (usable.some((q) => close(q.si, -v) && sameKind(q))) {
        outs.push("inconclusive");
        notes.push(`${n.id}: sign inferred from wording (${v}); EIE-04 cannot confirm it`);
        continue;
      }
      outs.push("fail");
      notes.push(`${n.id}: ${v} is not a value stated in the question`);
    }
    // A stated quantity no step uses may be the one the question turns on
    // ("a bus stop 27 m ahead"): never verified then.
    // Counted, not just matched: two stated "5 s" need two given nodes, or one
    // of them is unused ("for 5 s, then for 5 s").
    const fits = (q: Quantity, n: (typeof graph.nodes)[number]) => {
      if (n.kind !== "given" || n.value === undefined) return false;
      const u = unitOf(n.unit);
      const qd = quantityDim(q);
      return (
        !!u &&
        !!qd &&
        sameDimension(u.dim, qd) &&
        close(Math.abs(n.value * u.scale), Math.abs(q.si))
      );
    };
    for (const q of usable) {
      const same = usable.filter((o) => graph.nodes.some((n) => fits(q, n) && fits(o, n)));
      const nodes = graph.nodes.filter((n) => fits(q, n));
      const used = nodes.length > 0 && nodes.length >= same.length;
      if (!used) {
        outs.push("inconclusive");
        notes.push(`the stated ${q.value} ${q.unit} is not used`);
      }
    }
    const outcome = worst(outs);
    checks.push({
      method: "given_provenance",
      outcome,
      detail: (outcome === "pass"
        ? "every given value is stated in the question"
        : notes.join("; ") || "no given values"
      ).slice(0, 500),
    });
  }

  // --------------------------------------------------------------- target_match
  {
    const meanings = new Map<string, string[]>();
    for (const f of kb.formulas)
      for (const v of f.variables) {
        const id = `${prefix(f.subject)}_${v.symbol}`;
        meanings.set(id, [...(meanings.get(id) ?? []), v.meaning ?? ""]);
      }
    for (const n of graph.nodes)
      if (n.kind === "constant" && n.ref) {
        const c = constants.get(n.ref);
        meanings.set(n.id, [...(meanings.get(n.id) ?? []), c?.name ?? ""]);
      }
    const desc = (input.target?.description ?? "")
      .toLowerCase()
      .replace(/\bhalf[\s-]+life\b/g, "halflife")
      // One quantity: "number of molecules" must not be split at "of".
      .replace(/\bnumber\s+of\s+(?:molecules|atoms|ions|particles)\b/g, "particlecount")
      .replace(/\bnumber\s+of\s+moles\b/g, "moleamount");
    const usesP1M8 = graph.nodes.some(
      (n) => n.kind === "formula" && !!n.ref && NOT_YET_CLEARED.has(n.ref),
    );
    const kinds = usesP1M8 ? ALL_KINDS : OLDER_KINDS;
    const asked = askedTags(desc, kinds);
    // Detail text quotes the question's own words, not the internal tokens above.
    const rawDesc = input.target?.description ?? "";
    // Kinds read from the whole description ("surface gravity of a planet of mass …") may
    // name a given, not what is asked: a rival then makes the match inconclusive, not failed.
    const loose = askedFromWholeDescription(desc, kinds);
    const answerNode = byId.get(graph.nodes.find((n) => n.id === graph.answer)?.inputs[0] ?? "");
    const overlap = (id: string) => {
      const tags = new Set((meanings.get(id) ?? []).flatMap((m) => [...meaningTags(m, kinds)]));
      return [...asked].filter((t) => tags.has(t)).length;
    };
    // Wording a single formula chain may not have dealt with: never verified.
    const stem = input.stem;
    const cue = SCOPE_CUES.find(([re]) => re.test(stem));
    const hasForce = graph.nodes.some((n) =>
      (meanings.get(n.id) ?? []).some((m) => meaningTags(m, kinds).has("force")),
    );
    const asks = stem.match(ASK_WORD)?.length ?? 0;
    const answerValue = graph.nodes.find((n) => n.id === graph.answer)?.value;
    const quad = graph.nodes.some((n) => n.kind === "formula" && n.ref?.startsWith("mat.quad."));
    const rootWords = quad
      ? /^(?:root|quadratic|formula|coefficients?|sign|positive|taking|given|by|a|b|c|x)$/
      : null;
    // A letter is plain only as the symbol of a stated value ("g = 10", "r = 2 m").
    const symbols = new Set(
      input.quantities.flatMap((q) => (q.symbol ? [q.symbol.toLowerCase()] : [])),
    );
    // The words of the unit EIE-01 read as asked ("in km/h"), once the answer carries it.
    const askedUnit = new Set(
      input.target?.unit &&
        graph.nodes.find((n) => n.id === graph.answer)?.unit === input.target.unit
        ? [...(input.target.unit.toLowerCase().match(/[a-z]+/g) ?? []), "measured", "expressed"]
        : [],
    );
    let rest = stem;
    for (const q of [...input.quantities].sort((x, y) => y.span[0] - x.span[0]))
      rest = rest.slice(0, q.span[0]) + " " + rest.slice(q.span[1]);
    // "carbon dioxide" is one substance; "carbon" alone is an element, not plain.
    rest = rest.replace(/\bcarbon\s+dioxide\b|\bCO2\b/gi, "cotwo");
    // "half-life" is one quantity; "half" alone may change what is asked and stays unknown.
    rest = rest
      .replace(/\bhalf[\s-]+life\b/gi, "halflife")
      // Two-word names of one quantity; "first", "rate", "constant", "simple" stay unknown alone.
      .replace(/\bfirst[\s-]+order\b/gi, "firstorder")
      .replace(/\brate\s+constant\b/gi, "rateconstant")
      .replace(/\bspring\s+constant\b/gi, "springconstant")
      .replace(/\bsimple\s+pendulum\b/gi, "simplependulum")
      // Only the full name is plain: "force of gravity" is a weight, not a centripetal force.
      .replace(/\bacceleration\s+due\s+to\s+gravity\b/gi, "acceleration gravityaccel")
      .replace(
        /\b(?:in|along)\s+the\s+direction\s+of\s+(?:the\s+|its\s+)?motion\b/gi,
        "alongmotion",
      );
    const unknown = [
      ...new Set(
        (rest.toLowerCase().match(/[a-zδ]+/g) ?? []).filter(
          (w) =>
            !PLAIN_WORDS.has(w) &&
            !(usesP1M8 && P1M8_WORDS.has(w)) &&
            !rootWords?.test(w) &&
            !symbols.has(w) &&
            !askedUnit.has(w),
        ),
      ),
    ];
    // Characters outside plain ASCII text: an en dash read as nothing ("–40"),
    // "½", "×", another script. U+2212 is EIE-01's own minus.
    const strange = [...new Set(rest.replace(/[\x20-\x7e\s°δΔ−]/g, ""))];
    const words = (rest.toLowerCase().match(/[a-zδ]+/g) ?? []).filter((w) => THINGS.has(w));
    const things = new Set(words);
    const circuit = things.has("resistor") || things.has("wire");
    const twoThings =
      things.size > 1 || (circuit && /\bbattery\b/.test(desc) && /resistance/.test(desc));
    // A quadratic has two roots: only "the + sign" names the one mat.quad.root_plus gives.
    const plusSign = /(?:\+|\bplus)\s*sign\b/i.test(stem);
    const minusSign = /(?:-|−|\bminus)\s*sign\b/i.test(stem);
    const signWord = /\bpositive\b/i.test(stem) ? 1 : /\bnegative\b/i.test(stem) ? -1 : 0;
    const formulaRefs = graph.nodes.flatMap((n) => (n.kind === "formula" && n.ref ? [n.ref] : []));
    const uses = (prefix: string) => formulaRefs.some((r) => r.startsWith(prefix));
    // Readings a formula chain can get wrong with plain words only.
    const instant =
      /\binitial\w*|\bstart\w*|\blaunch\w*|\bwhen\b|\bbeginning\b/.test(desc) &&
      formulaRefs.length > 1;
    const partFlight = asked.has("time") && /\bmaximum\s+height\b|\bhighest\b|\btop\b/i.test(stem);
    const quadForm =
      quad &&
      (/\bif\b|\bx\s*=|\bwith\s+x\b/i.test(stem) ||
        (/x\s*(?:\^\s*2|²)/.test(stem) &&
          !/\ba\s*\*?\s*x\s*(?:\^\s*2|²)\s*\+\s*b\s*\*?\s*x\s*\+\s*c\b/.test(stem)));
    const contextual =
      (uses("phy.grav.escape") && /\babove\b|\borbit\w*/i.test(stem)) ||
      // G M / R: allowlist, the mass must be the planet's ("a 2 kg mass on a planet" is not).
      ((uses("phy.grav.surface_g") || uses("phy.grav.escape")) &&
        !/\b(?:planet|moon|earth|star)\s+(?:of|has|having|with|whose)\s+(?:a\s+)?mass\b|\bmass\s+of\s+the\s+(?:planet|moon|earth|star)\b|\bits\s+mass\b/i.test(
          stem,
        )) ||
      // A carried mass is not the carrier's mass.
      (/\bcarr(?:y|ies|ied|ying)\b/i.test(stem) &&
        /\bmass\b|\bkg\b/i.test(stem) &&
        !/\bcurrent\b/i.test(stem)) ||
      (uses("che.mole.amount_from_mass") && /\bsolution\b/i.test(stem)) ||
      (uses("che.sol.") && /\bwater\b/i.test(stem)) ||
      // Molality divides by the solvent's mass; "500 g of solution" includes the solute.
      // Allowlist: verified only when the mass is named as the solvent's.
      (uses("che.sol.molality") &&
        (/\bsolution\b|\bwith\b/i.test(stem) ||
          !/\d\s*(?:g|kg)\s+of\s+(?:the\s+)?solvent\b|\bmass\s+of\s+(?:the\s+)?solvent\s+is\b/i.test(
            stem,
          ))) ||
      // "Net": net work, net charge or net momentum differ from what one formula gives
      // (a capacitor's net charge is 0; at uniform speed net work is 0).
      (/\bnet\b/i.test(stem) &&
        ["phy.energy.", "phy.momentum.", "phy.cap.", "phy.elec.power", "phy.circ."].some((f) =>
          uses(f),
        )) ||
      // Work done BY the moved body is the reaction's work, with the opposite sign.
      (uses("phy.energy.work_constant_force") &&
        /\bby\s+(?:the|a|an)\s+(?!(?:applied\s+|external\s+)?force\b)\w+/.test(desc)) ||
      // W = F d holds only for a force along the motion. Allowlist: the stem must say so,
      // so a braking force, a force on a circle or at an angle is never verified.
      (uses("phy.energy.work_constant_force") &&
        (!/\b(?:in|along)\s+the\s+direction\s+of\s+(?:the\s+|its\s+)?motion\b/i.test(stem) ||
          /\bbrak\w*|\bretard\w*|\bdecelerat\w*|\bslow\w*|\bfriction\w*|\bresist\w*|\bdown\b|\bup\b|\bcircle\b|\buniform\w*|\brest\b|\bnet\b/i.test(
            stem,
          ))) ||
      // m g h is the energy at a height above the reference level; a body moving down,
      // falling or dropping leaves the sign and the reference open.
      (uses("phy.energy.potential_gravity") &&
        /\bdown\w*|\bfall\w*|\bfell\b|\bdrop\w*|\bmoves?\b|\blower\w*|\bdescend\w*|\bchange\b/i.test(
          stem,
        )) ||
      // mgh holds only for heights small against the planet's radius.
      (uses("phy.energy.potential_gravity") &&
        (/\bkm\b|\bkilomet\w*|\bsatellite\w*|\borbit\w*|\bplanet\w*|\bradius\b/i.test(stem) ||
          input.quantities.some((q) => {
            const d = quantityDim(q);
            const m = unitOf("m")?.dim;
            return !!d && !!m && sameDimension(d, m) && Math.abs(q.si) > 3.2e4;
          }))) ||
      // Circular motion needs the radius; a circumference, diameter or "3 m across" is not it.
      // Allowlist: the radius must be the circle's or the path's, not a planet's.
      (uses("phy.circ.") &&
        !/\bcircle\s+of\s+radius\b|\bradius\s+of\s+(?:the\s+)?(?:circle|path|track|orbit)\b|\bcircular\s+\w+\s+of\s+radius\b|\br\s*=/i.test(
          stem,
        )) ||
      // Surface gravity: a height, depth or altitude means g somewhere else.
      (uses("phy.grav.surface_g") &&
        /\babove\b|\bheight\b|\baltitude\b|\bdepth\b|\bbelow\b|\borbit\w*|\bsatellite\w*/i.test(
          stem,
        )) ||
      // Speeds above 0.1 c: momentum, kinetic energy and de Broglie need relativity.
      graph.nodes.some((n) => {
        const u = unitOf(n.unit);
        return (
          !!u &&
          n.value !== undefined &&
          sameDimension(u.dim, [1, 0, -1, 0, 0, 0, 0]) &&
          Math.abs(n.value * u.scale) > 0.1 * SPEED_OF_LIGHT
        );
      }) ||
      // An angular frequency (rad/s) is not a frequency in Hz.
      input.quantities.some((q) => /rad/.test(q.unit) && q.unit !== "rad") ||
      // A de Broglie wavelength must come from the de Broglie relation.
      (/de broglie/.test(desc) && !uses("phy.dual.de_broglie")) ||
      // Ionic compounds have formula units, not molecules.
      (uses("che.mole.particles") && /\bnacl\b|\bnaoh\b|\bkcl\b|\bsalt\b/i.test(stem));
    const uncleared = formulaRefs.filter((f) => NOT_YET_CLEARED.has(f));
    // A mass kept in, held by or placed on something else is not that thing's mass.
    const heldMass =
      /\b(?:kg|g)\s+mass\s+(?:is\s+)?(?:kept|held|placed|carried|put|in|on|inside)\b|\bmass\s+of\s+[\d.e+-]+\s*k?g\s+(?:is\s+)?(?:kept|held|placed|carried|put|in|on|inside)\b/i.test(
        stem,
      );
    const scopeNote = uncleared.length
      ? `${uncleared.join(", ")} not yet cleared for verification (P1-M8 formulas wait for a human-reviewed evaluation)`
      : heldMass
        ? "a mass kept in or held by something else is not that thing's mass"
        : instant
          ? "the question asks for a value at an instant; EIE-04 cannot tell whether the chain reports that instant"
          : partFlight
            ? "the question asks for a time tied to a point of the path"
            : quadForm
              ? "the equation is not written as a x^2 + b x + c"
              : contextual
                ? "the wording leaves open what a stated value stands for (a height above a surface, a solution's mass, the solvent's volume, a radius not named, a height too large for m g h, a speed near c, an angular frequency, a salt's formula units, a force not along the motion, a downward move)"
                : strange.length
                  ? `the question contains characters EIE-04 does not read (${strange.join(" ")})`
                  : twoThings
                    ? `the question is about more than one thing (${[...things].join(", ")})`
                    : /time of flight\b[^.]*\b(?:to|till|until|up\s+to)\b/.test(desc)
                      ? "the question asks for part of the flight"
                      : quad && (minusSign || !plusSign)
                        ? "a quadratic has two roots and the question does not ask for the + sign"
                        : quad &&
                            signWord !== 0 &&
                            answerValue !== undefined &&
                            Math.sign(answerValue) !== signWord
                          ? "the + root does not have the sign the question names"
                          : unknown.length
                            ? `the question uses words outside EIE-04's plain vocabulary (${unknown.slice(0, 6).join(", ")}); it cannot tell whether they change what is asked`
                            : cue
                              ? `the question mentions ${cue[1]}; EIE-04 cannot tell whether the solution allows for it`
                              : hasForce && GRAVITY_CUE.test(stem)
                                ? "vertical motion with a force: EIE-04 cannot tell whether gravity was allowed for"
                                : asks > 1 || /\band\s+(?:the|its|also)\b/.test(desc)
                                  ? "the question asks for more than one thing"
                                  : answerValue !== undefined &&
                                      answerValue < 0 &&
                                      ![...asked].some((t) => SIGNED_KINDS.has(t)) &&
                                      !input.quantities.some(
                                        (q) => Number.isFinite(q.si) && q.si < 0,
                                      )
                                    ? "a negative answer to a question that states no signed value: a magnitude may be asked"
                                    : null;
    let outcome: Outcome;
    let detail: string;
    if (!answerNode || !asked.size) {
      outcome = "inconclusive";
      detail = `EIE-04 cannot tell what "${rawDesc.slice(0, 80)}" asks for`;
    } else {
      const mine = overlap(answerNode.id);
      const rival = graph.nodes.find(
        (n) => n.id !== answerNode.id && n.kind !== "answer" && overlap(n.id) > mine,
      );
      // A question does not ask for what it states: a tie with a given is
      // settled for the computed answer; a tie between computed steps is not.
      const tie = graph.nodes.find(
        (n) =>
          n.id !== answerNode.id &&
          (n.kind === "formula" || n.kind === "compute") &&
          overlap(n.id) === mine,
      );
      const repeatsGiven = answerNode.kind === "given" || answerNode.kind === "constant";
      const meaningText = (meanings.get(answerNode.id) ?? []).join(" / ");
      const endWrong =
        (/\binitial\w*/.test(desc) &&
          /\bfinal\b/.test(meaningText) &&
          !/\binitial\b/.test(meaningText)) ||
        (/\b(?:final|after)\b/.test(desc) &&
          /\binitial\b/.test(meaningText) &&
          !/\bfinal\b/.test(meaningText));
      if (rival && loose && !endWrong) {
        outcome = "inconclusive";
        detail = `EIE-04 reads what "${rawDesc.slice(0, 60)}" asks for only loosely`;
      } else if (rival || endWrong) {
        outcome = "fail";
        detail = rival
          ? `asked "${rawDesc.slice(0, 60)}"; ${rival.id} fits better than the answer ${answerNode.id}`
          : `asked "${rawDesc.slice(0, 60)}"; the answer ${answerNode.id} is the other end of the motion`;
      } else if (repeatsGiven) {
        outcome = "inconclusive";
        detail = `the answer ${answerNode.id} only repeats a stated value`;
      } else if (tie) {
        outcome = "inconclusive";
        detail = `asked "${rawDesc.slice(0, 60)}"; ${tie.id} fits as well as the answer ${answerNode.id}`;
      } else if (scopeNote) {
        outcome = "inconclusive";
        detail = scopeNote;
      } else if (mine > 0 && loose) {
        // Kinds read only from the tail may belong to a given ("… in the amount of gas"):
        // never a pass.
        outcome = "inconclusive";
        detail = `EIE-04 reads what "${rawDesc.slice(0, 60)}" asks for only loosely`;
      } else if (mine > 0) {
        outcome = "pass";
        detail = `the answer ${answerNode.id} (${meaningText.slice(0, 80)}) is what is asked`;
      } else {
        outcome = "inconclusive";
        detail = `asked "${rawDesc.slice(0, 60)}"; ${answerNode.id} (${meaningText.slice(0, 60)}) not recognised as it`;
      }
    }
    checks.push({ method: "target_match", outcome, detail: detail.slice(0, 500) });
  }

  const get = (m: Check["method"]) => checks.find((c) => c.method === m)?.outcome;
  if (checks.some((c) => c.outcome === "fail")) return verdict("refuted");
  const required = [
    "recompute_independent",
    "back_substitution",
    "dimensional_analysis",
    "given_provenance",
    "target_match",
  ] as const;
  return verdict(required.every((m) => get(m) === "pass") ? "verified" : "unverified");
}
