/**
 * EIE-05 faithfulness checker (P1-M5). Checks that an explanation says only
 * what its solution graph says. It shares no code with the composer
 * (compose.ts): numbers, units, symbols and names are read back from the
 * text with this file's own parsing and matched against the nodes each step
 * cites.
 *
 * Faithful means traceable, not good: a faithful explanation can still be
 * unclear or pitched at the wrong level. That is for human reviewers
 * (reviewer acceptance ≥ 90 %, docs/PHASE1_APPROVAL.md §2).
 *
 * Checks, per explanation:
 *   citations   every cited node exists
 *   coverage    every given, constant, formula and the answer is cited
 *   order       no step uses a value before a step has introduced it
 *   numbers     every number in a step equals a cited node's value (to the
 *               precision written) or a literal of the cited formula
 *   units       a number followed by a unit carries that node's unit
 *   symbols     "x =" names a cited node or a variable of a cited formula
 *   names       a formula or constant named in a step is the one cited
 *   meanings    "the <quantity>" matches a meaning of the cited node
 *   answer      the last step states the answer's value and unit
 */
import type { Explanation, SolutionGraph, SolutionNode } from "../qr/types.ts";
import { parseUnit } from "../units.ts";

const isUnit = (u: string) => {
  try {
    parseUnit(u);
    return true;
  } catch {
    return false;
  }
};

export const FAITHFULNESS_VERSION = "eie-05-faith/1";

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

/** A number as written: "12.5", "-3", "6.674 × 10^-11". */
const NUMBER = /(?<![A-Za-z0-9_.^])(-?\d+(?:\.\d+)?)(?:\s*×\s*10\^(-?\d+))?(?![A-Za-z0-9_])/g;

/** Agreement to the precision the text uses (the last written digit, at least 4 s.f.). */
function agrees(mantissa: string, exp: string | undefined, v: number): boolean {
  const x = Number(mantissa) * 10 ** Number(exp ?? 0);
  if (!Number.isFinite(x)) return false;
  if (x === 0 || v === 0) return Math.abs(x - v) < 1e-12;
  if (Math.sign(x) !== Math.sign(v)) return false;
  // Half a unit in the last written place, or 4-significant-figure rounding, whichever is larger.
  const decimals = mantissa.split(".")[1]?.length ?? 0;
  const half = 0.5 * 10 ** (Number(exp ?? 0) - decimals);
  return Math.abs(x - v) <= Math.max(half, 5e-4 * Math.abs(v)) * 1.0001;
}

const symbolOf = (id: string) => id.replace(/^(?:sci|mat)_/, "");
const prefixOf = (subject: string) => (subject === "mathematics" ? "mat" : "sci");

export function checkFaithfulness(
  explanation: Explanation,
  graph: SolutionGraph,
  kb: FaithKnowledge,
): FaithReport {
  const problems: FaithProblem[] = [];
  const add = (step: number, check: string, detail: string) =>
    problems.push({ step, check, detail: detail.slice(0, 300) });
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const formulas = new Map(kb.formulas.map((f) => [f.id, f]));
  const constants = new Map(kb.constants.map((c) => [c.id, c]));
  const steps = explanation.steps;
  // Meanings come only from the formulas this graph uses: "u" is not "final velocity" here
  // because another library formula happens to use that letter.
  const graphFormulas = graph.nodes
    .flatMap((n) => (n.kind === "formula" && n.ref ? [formulas.get(n.ref)] : []))
    .filter((f): f is FaithFormula => !!f);

  // citations
  steps.forEach((s, i) => {
    for (const id of s.nodes) if (!byId.has(id)) add(i, "citations", `cites unknown node ${id}`);
  });

  // coverage: every node is introduced by a step of its own (its first citation)
  const introducedAt = new Map<string, number>();
  steps.forEach((s, i) => {
    const first = s.nodes[0];
    if (first !== undefined && !introducedAt.has(first)) introducedAt.set(first, i);
  });
  for (const n of graph.nodes)
    if (n.kind !== "lookup" && n.kind !== "compute" && !introducedAt.has(n.id))
      add(-1, "coverage", `no step introduces ${n.id}`);

  // order: a step uses only values introduced before it
  steps.forEach((s, i) => {
    for (const id of s.nodes.slice(1)) {
      const at = introducedAt.get(id);
      if (at === undefined || at >= i) add(i, "order", `${id} is used before a step introduces it`);
    }
  });

  steps.forEach((s, i) => {
    const cited = s.nodes.map((id) => byId.get(id)).filter((n): n is SolutionNode => !!n);
    const citedFormulas = cited
      .filter((n) => n.kind === "formula" && n.ref)
      .map((n) => formulas.get(n.ref!))
      .filter((f): f is FaithFormula => !!f);
    const values = cited.flatMap((n) => (n.value === undefined ? [] : [n]));

    // Literals a cited formula may legitimately show ("2" in 2·a·s, "0.5").
    const literals = new Set<number>();
    for (const t of [
      ...citedFormulas.map((f) => f.expr),
      ...cited.flatMap((n) => [n.expr ?? "", n.equation ?? ""]),
    ])
      for (const m of t.matchAll(/(?<![A-Za-z0-9_.])\d+(?:\.\d+)?/g)) literals.add(Number(m[0]));

    // Remove the cited units first, so "m/s^2" is never read as a number.
    let text = s.text;
    const units = [
      ...new Set(cited.map((n) => n.unit).filter((u): u is string => !!u && u !== "1")),
    ].sort((a, b) => b.length - a.length);

    // units: "<number> <unit>" must be a cited node of that value with that unit
    for (const m of s.text.matchAll(NUMBER)) {
      const after = s.text.slice((m.index ?? 0) + m[0].length);
      const u = /^ ([^\s,;]+?)(?=[.,;]?(?:\s|$))/.exec(after)?.[1];
      if (!u || /^[=×+\-/(),]/.test(u) || !/[A-Za-zΩμ°%]/.test(u)) continue;
      if (!units.includes(u) && !isUnit(u)) continue; // an ordinary word, not a unit
      const ok = values.some((n) => n.unit === u && agrees(m[1]!, m[2], n.value!));
      if (!ok) add(i, "units", `"${m[0]} ${u}" is not a cited value with that unit`);
    }
    for (const u of units) text = text.split(u).join(" ");
    text = text.replace(/\^\s*\(?-?\d+\)?(?!\s*[0-9])/g, (x, off: number, all: string) =>
      /×\s*10\s*$/.test(all.slice(0, off)) ? x : " ",
    );

    // numbers
    for (const m of text.matchAll(NUMBER)) {
      const x = Number(m[1]) * 10 ** Number(m[2] ?? 0);
      const fromNode = values.some((n) => agrees(m[1]!, m[2], n.value!));
      const fromFormula = m[2] === undefined && literals.has(x);
      if (!fromNode && !fromFormula) add(i, "numbers", `${m[0]} is not a value of the cited nodes`);
    }

    // symbols: "x = …"
    const allowed = new Set<string>([
      ...cited.map((n) => symbolOf(n.id)),
      ...citedFormulas.flatMap((f) => [f.defines, ...f.variables.map((v) => v.symbol)]),
    ]);
    for (const m of s.text.matchAll(/(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)\s*=/g))
      if (!allowed.has(m[1]!)) add(i, "symbols", `${m[1]} is not a cited quantity`);

    // names, and the law exactly as the Knowledge Layer states it
    for (const m of s.text.matchAll(/\bUse (.+?): (.+?)\. (?:Substituting|With)\b/g)) {
      const f = citedFormulas.find((x) => x.name === m[1]);
      if (!f) add(i, "names", `"${m[1]}" is not the cited formula`);
      else {
        const norm = (t: string) => t.replace(/×/g, "*").replace(/\s+/g, "");
        if (norm(m[2]!) !== norm(`${f.defines} = ${f.expr}`))
          add(i, "names", `"${m[2]}" is not ${f.name} as the Knowledge Layer states it`);
      }
    }
    if (/\bUse /.test(s.text) && !/\bUse (.+?): (.+?)\. (?:Substituting|With)\b/.test(s.text))
      add(i, "names", "a formula step does not state its law");

    // assignments: "x = 5 m/s" states the value and unit of the cited node x
    const primary = cited[0];
    for (const m of s.text.matchAll(
      /(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*) = (-?\d+(?:\.\d+)?)(?:\s*×\s*10\^(-?\d+))?(?: ([^\s,;]+?))?(?=[.,;](?:\s|$)|$)/g,
    )) {
      const node = cited.find((n) => symbolOf(n.id) === m[1]);
      if (!node || node.value === undefined) continue;
      const unit = m[4] && (units.includes(m[4]) || isUnit(m[4])) ? m[4] : undefined;
      if (!agrees(m[2]!, m[3], node.value))
        add(i, "numbers", `${m[1]} is ${node.value}, not ${m[2]}`);
      if ((node.unit ?? "1") !== (unit ?? "1") && !(node.unit === "1" && !unit))
        add(i, "units", `${m[1]} is in ${node.unit ?? "no unit"}, not ${unit ?? "no unit"}`);
    }
    // the result of a substitution: the last "= value unit" is the step's own node
    if (primary?.kind === "formula" && primary.value !== undefined) {
      const results = [
        ...s.text.matchAll(
          /= (-?\d+(?:\.\d+)?)(?:\s*×\s*10\^(-?\d+))?(?: ([^\s,;]+?))?(?=[.,;](?:\s|$)|$)/g,
        ),
      ];
      const r = results[results.length - 1];
      if (!r || !agrees(r[1]!, r[2], primary.value))
        add(i, "numbers", "the step does not end with its own result");
      else if ((primary.unit ?? "1") !== (r[3] ?? "1"))
        add(i, "units", `the result is in ${primary.unit}, not ${r[3] ?? "no unit"}`);
    }
    for (const m of s.text.matchAll(/\bTake the (.+?):/g)) {
      const names = cited.flatMap((n) =>
        n.kind === "constant" && n.ref ? [constants.get(n.ref)?.name] : [],
      );
      if (!names.includes(m[1])) add(i, "names", `"${m[1]}" is not the cited constant`);
    }

    // meanings: "the <quantity>" after a value, and "So the <quantity> is"
    const meaningsOf = (id: string) =>
      graphFormulas.flatMap((f) =>
        f.variables
          .filter((v) => `${prefixOf(f.subject)}_${v.symbol}` === id)
          .map((v) => v.meaning),
      );
    // ", the X." and "Given X:" describe the step's own node; "So the X is" the reported node.
    const own = new Set(primary ? meaningsOf(primary.id) : []);
    const reported = primary?.kind === "answer" ? cited[1] : undefined;
    const ofReported = new Set(reported ? meaningsOf(reported.id) : []);
    for (const m of s.text.matchAll(/, the (.+?)\.$/g))
      if (!own.has(m[1]!)) add(i, "meanings", `"${m[1]}" is not what ${primary?.id} stands for`);
    for (const m of s.text.matchAll(/^Given (.+?):/g))
      if (!own.has(m[1]!)) add(i, "meanings", `"${m[1]}" is not what ${primary?.id} stands for`);
    for (const m of s.text.matchAll(/\bSo the (.+?) is /g))
      if (m[1] !== "answer" && !ofReported.has(m[1]!))
        add(
          i,
          "meanings",
          `"${m[1]}" is not what ${reported?.id ?? "the reported node"} stands for`,
        );
  });

  // answer: the last step states the answer's value and unit
  const ans = byId.get(graph.answer);
  const last = steps[steps.length - 1];
  if (!ans || ans.value === undefined) add(-1, "answer", "the graph has no answer value");
  else if (!last || !last.nodes.includes(ans.id))
    add(steps.length - 1, "answer", "the last step does not cite the answer");
  else {
    const stated = [...last.text.matchAll(NUMBER)].some((m) => {
      const unit = /^ ([^\s,;]+?)(?=[.,;]?(?:\s|$))/.exec(
        last.text.slice((m.index ?? 0) + m[0].length),
      )?.[1];
      const unitOk = !ans.unit || ans.unit === "1" || unit === ans.unit;
      return unitOk && agrees(m[1]!, m[2], ans.value!);
    });
    if (!stated)
      add(steps.length - 1, "answer", "the last step does not state the answer's value and unit");
  }

  return { faithful: problems.length === 0, problems };
}
