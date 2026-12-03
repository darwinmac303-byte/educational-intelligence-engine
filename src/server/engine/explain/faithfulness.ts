/**
 * EIE-05 faithfulness checker (P1-M5). Checks that an explanation says only
 * what its solution graph says. It shares no code with the composer
 * (compose.ts): every step is parsed back with this file's own grammar and
 * each part is matched against the graph and the Knowledge Layer.
 *
 * The checker is strict by design (eie-05-faith/2). A step is faithful only
 * if the WHOLE text is one of the sentence forms below and every part of it
 * checks out. Text it cannot fully parse is rejected, never skipped, so free
 * prose, e-notation, numbers in words, other unit spellings and look-alike
 * characters all fail. A future model composer is held to the same forms.
 *
 *   Given [<meaning>]: <sym> = <num>[ <unit>].
 *   Take the <constant name>: <sym> = <num>[ <unit>].
 *   Use <formula name>: <law>. Substituting, <sym> = <expr> = <num>[ <unit>][, the <meaning>].
 *   Use <formula name>: <law>. With <sym> = <num>[ <unit>], ..., solve it for <sym>: <sym> = <num>[ <unit>][, the <meaning>].
 *   So the <meaning> is <num>[ <unit>].
 *
 * Per step: the cited nodes are exactly the nodes the form needs (the node
 * it introduces, then that node's graph inputs); the symbol, value, unit,
 * name, law and meaning are the introduced node's; a substitution has the
 * structure of the node's own expression, with each input's value in its
 * place. Across steps: no empty or repeated step; every given, constant,
 * formula and the answer is introduced exactly once, after its graph
 * inputs; the last step reports the answer. Misconceptions must be the
 * Knowledge Layer's own text for a formula the graph uses.
 *
 * Faithful means traceable, not good: a faithful explanation can still be
 * unclear or pitched at the wrong level. That is for human reviewers
 * (reviewer acceptance ≥ 90 %, docs/PHASE1_APPROVAL.md §2). Faithful to the
 * graph is also not correct: a graph that misreads the question is
 * explained faithfully.
 */
import type { Explanation, SolutionGraph, SolutionNode } from "../qr/types.ts";

export const FAITHFULNESS_VERSION = "eie-05-faith/2";

export type FaithFormula = {
  readonly id: string;
  readonly name: string;
  readonly subject: string;
  readonly defines: string;
  readonly expr: string;
  readonly variables: readonly { readonly symbol: string; readonly meaning: string }[];
};
export type FaithKnowledge = {
  readonly formulas: readonly FaithFormula[];
  readonly constants: readonly { readonly id: string; readonly name: string }[];
  readonly misconceptions: readonly {
    readonly formula?: string;
    readonly belief: string;
    readonly correction: string;
  }[];
};

export type FaithProblem = {
  readonly step: number;
  readonly check: string;
  readonly detail: string;
};
export type FaithReport = {
  readonly faithful: boolean;
  readonly problems: readonly FaithProblem[];
};

/** A number as this checker accepts it: "12.5", "-3", "6.674 × 10^-11". Nothing else. */
const NUM = String.raw`-?\d+(?:\.\d+)?(?: × 10\^-?\d+)?`;
const SYM = String.raw`[A-Za-z_][A-Za-z0-9_]*`;
/** A unit token: no spaces, commas or semicolons; it must equal the node's unit exactly. */
const UNIT = String.raw`[^\s,;]+?`;

function parseNum(t: string): { mantissa: string; exp: number } | undefined {
  // No leading zeros ("02") and no "-0": a number is written one way only.
  const m = /^(-?(?:0|[1-9]\d*)(?:\.\d+)?)(?: × 10\^(-?[1-9]\d*))?$/.exec(t);
  if (!m || /^-0(?:\.0+)?$/.test(m[1]!)) return undefined;
  return { mantissa: m[1]!, exp: Number(m[2] ?? 0) };
}

/**
 * A written number agrees with a value when both hold: it is within half a
 * unit of its last written digit, and within 4 significant figures. So extra
 * digits the graph does not hold fail ("2.001" for 2), and so does a coarser
 * rounding than the composer's ("1 × 10^4" for 11187).
 */
function agrees(t: string, v: number | undefined): boolean {
  const n = parseNum(t);
  if (!n || v === undefined || !Number.isFinite(v)) return false;
  const x = Number(n.mantissa) * 10 ** n.exp;
  if (!Number.isFinite(x)) return false;
  // Zero only for zero: "0" never stands for 9.1 × 10^-31.
  if (v === 0 || x === 0) return x === 0 && v === 0;
  if (Math.sign(x) !== Math.sign(v)) return false;
  // The last written significant place: decimals, or for a whole number its trailing zeros
  // ("11190" is written to the tens). The 4-s.f. bound below still applies.
  const [whole, frac] = n.mantissa.replace("-", "").split(".");
  const place = frac ? -frac.length : (/0+$/.exec(whole!)?.[0].length ?? 0);
  const half = 0.5 * 10 ** (n.exp + place);
  const slack = 1 + 1e-9;
  return Math.abs(x - v) <= half * slack && Math.abs(x - v) <= 5e-4 * Math.abs(v) * slack;
}

const symbolOf = (id: string) => id.replace(/^(?:sci|mat)_/, "");
const prefixOf = (subject: string) => (subject === "mathematics" ? "mat" : "sci");
const normLaw = (t: string) => t.replace(/×/g, "*").replace(/\s+/g, "");
const unitOk = (node: SolutionNode, written: string | undefined) =>
  !node.unit || node.unit === "1" ? written === undefined : written === node.unit;

/* ------------------------------------------------------------ expressions */

type Tok =
  | { readonly t: "val"; readonly text: string }
  | { readonly t: "bval"; readonly text: string }
  | { readonly t: "id"; readonly id: string }
  | { readonly t: "op"; readonly op: string }
  | { readonly t: "name"; readonly name: string };

/** Tokens of an engine expression: ids, numeric literals, operators, function names. */
function exprTokens(expr: string): Tok[] | undefined {
  const out: Tok[] = [];
  const re =
    /\s*(?:((?:sci|mat)_[A-Za-z0-9_]+)|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/^(),]))/y;
  let i = 0;
  while (i < expr.length && !/^\s+$/.test(expr.slice(i))) {
    re.lastIndex = i;
    const m = re.exec(expr);
    if (!m) return undefined;
    if (m[1]) out.push({ t: "id", id: m[1] });
    else if (m[2]) out.push({ t: "val", text: m[2] });
    else if (m[3]) out.push({ t: "name", name: m[3] });
    else out.push({ t: "op", op: m[4]! });
    i = re.lastIndex;
  }
  return out;
}

/**
 * Tokens of a written substitution. A bracketed single number, "(3)",
 * "(-2)" or "(6.674 × 10^-11)", is one bracketed value; any other number is
 * a bare unsigned value (a leading "-" is an operator); "×" is
 * multiplication.
 */
const TEXT_TOKEN = new RegExp(
  String.raw`\s*(?:\((-?\d+(?:\.\d+)?(?: × 10\^-?\d+)?)\)|(\d+(?:\.\d+)?)(?![\d.])|([A-Za-z_][A-Za-z0-9_]*)|(×|[-+/^(),]))`,
  "y",
);
function textTokens(text: string): Tok[] | undefined {
  const out: Tok[] = [];
  let i = 0;
  while (i < text.length && !/^\s+$/.test(text.slice(i))) {
    TEXT_TOKEN.lastIndex = i;
    const m = TEXT_TOKEN.exec(text);
    if (!m) return undefined;
    if (m[1] !== undefined) out.push({ t: "bval", text: m[1] });
    else if (m[2] !== undefined) out.push({ t: "val", text: m[2] });
    else if (m[3]) out.push({ t: "name", name: m[3] });
    else out.push({ t: "op", op: m[4] === "×" ? "*" : m[4]! });
    i = TEXT_TOKEN.lastIndex;
  }
  return out;
}

/**
 * The written substitution has exactly the structure of the node's own
 * expression: the same operators, functions and literals in the same
 * places, and in each id's place that input's value. Values in the wrong
 * places, a changed operator or exponent, or sin for cos all fail.
 */
function substitutionProblem(
  written: string,
  expr: string,
  byId: ReadonlyMap<string, SolutionNode>,
): string | undefined {
  const a = textTokens(written);
  const b = exprTokens(expr);
  if (!a) return "the substitution has text the checker cannot read";
  if (!b) return "the formula expression cannot be read";
  // A bracketed value stands for one value where the expression has an id, or for
  // "(", value, ")" where the expression itself has brackets, as in sin(theta).
  let p = 0;
  let q = 0;
  const valueFits = (x: Tok, y: Tok) =>
    (x.t === "val" || x.t === "bval") &&
    (y.t === "id" ? agrees(x.text, byId.get(y.id)?.value) : y.t === "val" && x.text === y.text);
  while (q < b.length) {
    const y = b[q]!;
    const x = a[p];
    if (!x) return "the substitution does not have the formula's structure";
    if (y.t === "id" || y.t === "val") {
      if (!valueFits(x, y))
        return y.t === "id"
          ? `the value of ${symbolOf(y.id)} is not in its place`
          : `the literal ${y.text} is not in its place`;
      p++;
      q++;
    } else if (y.t === "op" && y.op === "(" && x.t === "bval") {
      const inner = b[q + 1];
      const close = b[q + 2];
      if (!inner || !close || close.t !== "op" || close.op !== ")" || !valueFits(x, inner))
        return "the substitution does not have the formula's structure";
      p++;
      q += 3;
    } else if (y.t === "op") {
      if (x.t !== "op" || x.op !== y.op) return `"${y.op}" is not in its place`;
      p++;
      q++;
    } else if (y.t === "name") {
      if (x.t !== "name" || x.name !== y.name) return `${y.name} is not in its place`;
      p++;
      q++;
    } else return "the substitution does not have the formula's structure";
  }
  if (p !== a.length) return "the substitution does not have the formula's structure";
  return undefined;
}

/* ------------------------------------------------------------ sentence forms */

const GIVEN = new RegExp(`^Given(?: (.+?))?: (${SYM}) = (${NUM})(?: (${UNIT}))?\\.$`);
const CONSTANT = new RegExp(`^Take the (.+?): (${SYM}) = (${NUM})(?: (${UNIT}))?\\.$`);
const SUBST = new RegExp(
  `^Use (.+?): (.+?)\\. Substituting, (${SYM}) = (.+) = (${NUM})(?: (${UNIT}))?(?:, the ([^.,;:]+))?\\.$`,
);
const SOLVE = new RegExp(
  `^Use (.+?): (.+?)\\. With (.+), solve it for (${SYM}): (${SYM}) = (${NUM})(?: (${UNIT}))?(?:, the ([^.,;:]+))?\\.$`,
);
const KNOWN = new RegExp(`^(${SYM}) = (${NUM})(?: (${UNIT}))?$`);
const ANSWER = new RegExp(`^So the (.+?) is (${NUM})(?: (${UNIT}))?\\.$`);

export function checkFaithfulness(
  explanation: Explanation,
  graph: SolutionGraph,
  kb: FaithKnowledge,
): FaithReport {
  const problems: FaithProblem[] = [];
  const add = (step: number, check: string, detail: string) => {
    problems.push({ step, check, detail: detail.slice(0, 300) });
  };
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const formulas = new Map(kb.formulas.map((f) => [f.id, f]));
  const constants = new Map(kb.constants.map((c) => [c.id, c]));
  const steps = explanation.steps;
  const chars = kbChars(kb);
  const graphRefs = new Set(
    graph.nodes.flatMap((n) => (n.kind === "formula" && n.ref ? [n.ref] : [])),
  );
  // Meanings come only from the formulas this graph uses: "u" is not "final velocity" here
  // because another library formula happens to use that letter.
  const graphFormulas = [...graphRefs]
    .map((r) => formulas.get(r))
    .filter((f): f is FaithFormula => !!f);
  // A node's meanings come from the formulas it is used in or defined by in this graph,
  // so "launch speed" cannot stand for a kinematics u in a graph with both formulas.
  const meaningsOf = (id: string) =>
    new Set(
      graph.nodes.flatMap((n) => {
        if (n.kind !== "formula" || !n.ref || (n.id !== id && !n.inputs.includes(id))) return [];
        const f = formulas.get(n.ref);
        return f
          ? f.variables
              .filter((v) => `${prefixOf(f.subject)}_${v.symbol}` === id)
              .map((v) => v.meaning)
          : [];
      }),
    );
  const sameSet = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && new Set(a).size === a.length && b.every((x) => a.includes(x));

  if (explanation.authoritative)
    add(-1, "authoritative", "explanations are not authoritative until EIE-05 meets its gate");
  const introducedAt = new Map<string, number>();
  const seenText = new Set<string>();

  steps.forEach((s, i) => {
    if (!s.text.trim()) add(i, "form", "the step is empty");
    if (seenText.has(s.text)) add(i, "form", "the step repeats an earlier step");
    seenText.add(s.text);
    // Plain ASCII, "×" and characters the Knowledge Layer's names use: no look-alike minus
    // signs, superscripts or other characters that read as something else.
    for (const ch of s.text)
      if (!/[\x20-\x7e×]/.test(ch) && !chars.has(ch))
        add(i, "form", `character U+${ch.codePointAt(0)!.toString(16)} is not allowed`);

    for (const c of s.nodes) if (!byId.has(c)) add(i, "citations", `cites unknown node ${c}`);
    const id = s.nodes[0];
    const node = id === undefined ? undefined : byId.get(id);
    if (!node || id === undefined) {
      add(i, "citations", "the step introduces no node");
      return;
    }
    if (introducedAt.has(id)) add(i, "coverage", `${id} is introduced twice`);
    else introducedAt.set(id, i);
    // order: every graph input of the introduced node was introduced by an earlier step
    for (const inp of node.inputs) {
      const at = introducedAt.get(inp);
      if (at === undefined || at >= i)
        add(i, "order", `${inp} is used before a step introduces it`);
    }

    const sym = symbolOf(id);
    const checkValue = (written: string, unit: string | undefined, of: SolutionNode) => {
      if (!agrees(written, of.value))
        add(i, "numbers", `${symbolOf(of.id)} is ${of.value}, not ${written}`);
      if (!unitOk(of, unit))
        add(
          i,
          "units",
          `${symbolOf(of.id)} is in ${of.unit ?? "no unit"}, not ${unit ?? "no unit"}`,
        );
    };
    const checkSym = (written: string) => {
      if (written !== sym) add(i, "symbols", `${written} is not ${sym}`);
    };
    const checkMeaning = (m: string | undefined, of: string) => {
      if (m !== undefined && !meaningsOf(of).has(m))
        add(i, "meanings", `"${m}" is not what ${of} stands for`);
    };

    switch (node.kind) {
      case "given": {
        const m = GIVEN.exec(s.text);
        if (!m) return add(i, "form", "not a recognised 'Given' sentence");
        if (!sameSet(s.nodes, [id])) add(i, "citations", "a given step cites only its node");
        checkMeaning(m[1], id);
        checkSym(m[2]!);
        checkValue(m[3]!, m[4], node);
        return;
      }
      case "constant": {
        const m = CONSTANT.exec(s.text);
        if (!m) return add(i, "form", "not a recognised 'Take the' sentence");
        if (!sameSet(s.nodes, [id])) add(i, "citations", "a constant step cites only its node");
        const c = node.ref ? constants.get(node.ref) : undefined;
        if (!c || c.name !== m[1]) add(i, "names", `"${m[1]}" is not the cited constant`);
        checkSym(m[2]!);
        checkValue(m[3]!, m[4], node);
        return;
      }
      case "formula": {
        const f = node.ref ? formulas.get(node.ref) : undefined;
        if (!f) return add(i, "names", `formula ${node.ref ?? id} is not in the Knowledge Layer`);
        if (!sameSet(s.nodes, [id, ...node.inputs]))
          add(i, "citations", "a formula step cites its node and exactly its inputs");
        const sub = SUBST.exec(s.text);
        const sol = sub ? null : SOLVE.exec(s.text);
        const m = sub ?? sol;
        if (!m) return add(i, "form", "not a recognised formula sentence");
        if (m[1] !== f.name) add(i, "names", `"${m[1]}" is not the cited formula`);
        if (normLaw(m[2]!) !== normLaw(`${f.defines} = ${f.expr}`))
          add(i, "names", `"${m[2]}" is not ${f.name} as the Knowledge Layer states it`);
        if (sub) {
          if (node.expr === undefined)
            return add(i, "form", "this formula node is solved, not substituted");
          checkSym(sub[3]!);
          const bad = substitutionProblem(sub[4]!, node.expr, byId);
          if (bad) add(i, "numbers", bad);
          checkValue(sub[5]!, sub[6], node);
          checkMeaning(sub[7], id);
        } else if (sol) {
          if (node.expr !== undefined)
            return add(i, "form", "this formula node is substituted, not solved");
          const items = sol[3]!.split(", ");
          const named = new Set<string>();
          for (const it of items) {
            const k = KNOWN.exec(it);
            const inp = k
              ? node.inputs
                  .map((x) => byId.get(x))
                  .find((n): n is SolutionNode => !!n && symbolOf(n.id) === k[1])
              : undefined;
            if (!k || !inp) {
              add(i, "form", `"${it}" is not a value of an input`);
              continue;
            }
            named.add(inp.id);
            checkValue(k[2]!, k[3], inp);
          }
          if (named.size !== node.inputs.length || items.length !== node.inputs.length)
            add(i, "coverage", "the known values are not exactly the formula's inputs");
          checkSym(sol[4]!);
          checkSym(sol[5]!);
          checkValue(sol[6]!, sol[7], node);
          checkMeaning(sol[8], id);
        }
        return;
      }
      case "answer": {
        const m = ANSWER.exec(s.text);
        if (!m) return add(i, "form", "not a recognised answer sentence");
        const src = node.inputs[0];
        if (!src || !sameSet(s.nodes, [id, src]))
          add(i, "citations", "the answer step cites the answer and the node it reports");
        if (m[1] !== "answer" && src) checkMeaning(m[1], src);
        checkValue(m[2]!, m[3], node);
        return;
      }
      default:
        add(i, "form", `${node.kind} steps are not explained`);
    }
  });

  // coverage: every given, constant, formula and the answer is introduced
  for (const n of graph.nodes)
    if (n.kind !== "lookup" && n.kind !== "compute" && !introducedAt.has(n.id))
      add(-1, "coverage", `no step introduces ${n.id}`);
  const last = steps[steps.length - 1];
  if (!last || last.nodes[0] !== graph.answer)
    add(steps.length - 1, "answer", "the last step does not report the answer");

  // misconceptions: only the Knowledge Layer's own text, for a formula this graph uses
  const allowed = new Set(
    kb.misconceptions
      .filter((m) => m.formula && graphRefs.has(m.formula))
      .map((m) => `A common mistake: ${m.belief} ${m.correction}`.replace(/\s+/g, " ").trim()),
  );
  explanation.misconceptions.forEach((t, k) => {
    if (!allowed.has(t))
      add(
        -1,
        "misconceptions",
        `misconception ${k} is not a Knowledge Layer misconception of this graph`,
      );
  });

  return { faithful: problems.length === 0, problems };
}

const charCache = new WeakMap<FaithKnowledge, Set<string>>();
/** Non-ASCII characters the Knowledge Layer's names and meanings use, minus look-alike dashes. */
function kbChars(kb: FaithKnowledge): Set<string> {
  let s = charCache.get(kb);
  if (!s) {
    s = new Set();
    for (const t of [
      ...kb.formulas.flatMap((f) => [f.name, ...f.variables.map((v) => v.meaning)]),
      ...kb.constants.map((c) => c.name),
    ])
      for (const ch of t) if (!/[\x20-\x7e]|[‐-―−]/.test(ch)) s.add(ch);
    charCache.set(kb, s);
  }
  return s;
}
