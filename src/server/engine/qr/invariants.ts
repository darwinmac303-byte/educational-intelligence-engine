/**
 * Structural rules of the QR contract (see ./types.ts). Pure functions; the
 * engines call them before handing a QR on, and tests pin them.
 */
import { createHash } from "node:crypto";
import { freeVariables, parse } from "../expr/parser.ts";
import { VALUE_METHODS } from "./types.ts";
import type {
  EngineId,
  QuestionRepresentation,
  QRProvenance,
  SolutionGraph,
  TraceEntry,
} from "./types.ts";

export type Problem = { readonly path: string; readonly message: string };

/** Stable id: SHA-256 of the whitespace-normalised stem and sorted options. */
export function qrId(stem: string, options?: Readonly<Record<string, string>>): string {
  const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
  const opts = options
    ? Object.keys(options)
        .sort()
        .map((k) => `${k}=${norm(options[k] ?? "")}`)
        .join("\u0001")
    : "";
  return createHash("sha256")
    .update(`${norm(stem)}\u0000${opts}`)
    .digest("hex");
}

/** Canonical JSON (sorted keys) so equal graphs hash equally. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** SHA-256 of a solution graph; EIE-04 records it in the verdict. */
export function solutionHash(g: SolutionGraph): string {
  return createHash("sha256").update(canonical(g)).digest("hex");
}

const NEEDS_REF = new Set(["constant", "lookup", "formula"]);
const NEEDS_EXPR = new Set(["formula", "compute"]);

/** Ids unique, inputs exist, no cycles, answer present, refs and exprs consistent. */
export function validateGraph(g: SolutionGraph): Problem[] {
  const problems: Problem[] = [];
  const byId = new Map<string, SolutionGraph["nodes"][number]>();
  for (const [i, n] of g.nodes.entries()) {
    if (byId.has(n.id)) problems.push({ path: `nodes[${i}]`, message: `duplicate id ${n.id}` });
    byId.set(n.id, n);
  }
  if (!byId.has(g.answer)) problems.push({ path: "answer", message: `no node ${g.answer}` });
  const answerNode = byId.get(g.answer);
  if (answerNode && answerNode.kind !== "answer")
    problems.push({
      path: "answer",
      message: `answer node ${g.answer} has kind ${answerNode.kind}`,
    });

  for (const n of g.nodes) {
    const at = `nodes.${n.id}`;
    for (const inp of n.inputs)
      if (!byId.has(inp)) problems.push({ path: at, message: `unknown input ${inp}` });
    if (NEEDS_REF.has(n.kind) && !n.ref)
      problems.push({ path: at, message: `${n.kind} node needs a Knowledge Layer ref` });
    if (NEEDS_EXPR.has(n.kind) && !n.expr && !(n.kind === "formula" && n.equation))
      problems.push({ path: at, message: `${n.kind} node needs an expr` });
    if (n.expr && n.equation)
      problems.push({ path: at, message: "a node has an expr or an equation, not both" });
    if (n.equation) {
      if (n.kind !== "formula")
        problems.push({ path: at, message: "only a formula node may be given by an equation" });
      try {
        const vars = freeVariables(parse(n.equation));
        if (!vars.has(n.id))
          problems.push({ path: at, message: `equation does not contain ${n.id}` });
        for (const v of vars)
          if (v !== n.id && !n.inputs.includes(v))
            problems.push({ path: at, message: `equation uses ${v}, which is not an input` });
      } catch (e) {
        problems.push({ path: at, message: `equation does not parse: ${(e as Error).message}` });
      }
    }
    if ((n.kind === "given" || n.kind === "constant" || n.kind === "lookup") && n.inputs.length)
      problems.push({ path: at, message: `${n.kind} node takes no inputs` });
    if (n.kind === "answer" && n.inputs.length === 0)
      problems.push({ path: at, message: "answer node must be derived from at least one input" });
    if (n.expr) {
      try {
        const vars = freeVariables(parse(n.expr));
        for (const v of vars)
          if (!n.inputs.includes(v))
            problems.push({ path: at, message: `expr uses ${v}, which is not an input` });
      } catch (e) {
        problems.push({ path: at, message: `expr does not parse: ${(e as Error).message}` });
      }
    }
  }

  // Cycle check (iterative DFS, colours: 0 new, 1 on stack, 2 done).
  const colour = new Map<string, number>();
  for (const start of byId.keys()) {
    if (colour.get(start)) continue;
    const stack: [string, number][] = [[start, 0]];
    colour.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const node = byId.get(top[0]);
      const next = node?.inputs[top[1]];
      if (next === undefined) {
        colour.set(top[0], 2);
        stack.pop();
        continue;
      }
      top[1]++;
      const c = colour.get(next) ?? 0;
      if (c === 1) {
        problems.push({ path: `nodes.${next}`, message: "cycle in solution graph" });
        return problems;
      }
      if (c === 0 && byId.has(next)) {
        colour.set(next, 1);
        stack.push([next, 0]);
      }
    }
  }
  return problems;
}

/** Contract rules across the whole QR. */
export function validateQR(qr: QuestionRepresentation): Problem[] {
  const problems: Problem[] = [];
  if (qr.id !== qrId(qr.text.stem, qr.text.options))
    problems.push({ path: "id", message: "id does not match the text" });
  if (qr.solution)
    for (const p of validateGraph(qr.solution))
      problems.push({ path: `solution.${p.path}`, message: p.message });

  if (qr.verdict?.status === "verified") {
    if (!qr.solution) problems.push({ path: "verdict", message: "verified without a solution" });
    const passed = qr.verdict.checks.filter((c) => c.outcome === "pass");
    const methods = new Set(passed.map((c) => c.method));
    if (methods.size < 2)
      problems.push({
        path: "verdict",
        message: "verified needs at least two passing checks by different methods",
      });
    if (!passed.some((c) => VALUE_METHODS.has(c.method)))
      problems.push({
        path: "verdict",
        message: "verified needs a passing check that establishes the value",
      });
    if (!qr.solution || qr.verdict.solutionHash !== solutionHash(qr.solution))
      problems.push({
        path: "verdict",
        message: "verdict was given for a different solution graph",
      });
    if (qr.verdict.checks.some((c) => c.outcome === "fail"))
      problems.push({ path: "verdict", message: "verified with a failing check" });
  }
  if (qr.verdict?.status === "refuted" && !qr.verdict.checks.some((c) => c.outcome === "fail"))
    problems.push({ path: "verdict", message: "refuted needs a failing check" });

  if (qr.explanation) {
    if (qr.verdict?.status !== "verified")
      problems.push({ path: "explanation", message: "explanations need a verified solution" });
    const ids = new Set(qr.solution?.nodes.map((n) => n.id) ?? []);
    for (const [i, s] of qr.explanation.steps.entries())
      for (const n of s.nodes)
        if (!ids.has(n))
          problems.push({ path: `explanation.steps[${i}]`, message: `cites unknown node ${n}` });
  }
  if (qr.placement && qr.placement.status === "classified" && !qr.placement.chapter)
    problems.push({ path: "placement", message: "classified without a chapter" });
  if (qr.provenance.aiGenerated && qr.provenance.permittedUses.includes("display"))
    problems.push({
      path: "provenance",
      message: "AI-generated content is not displayable until it passes the content pipeline",
    });
  return problems;
}

/**
 * May a student be shown this answer as correct? Only with a verified
 * verdict, a valid QR, and display permitted by provenance. The release
 * gates (docs/PHASE1_APPROVAL.md §2) are applied by the caller on top.
 */
export function showableAsCorrect(qr: QuestionRepresentation): boolean {
  return (
    qr.verdict?.status === "verified" &&
    qr.provenance.permittedUses.includes("display") &&
    validateQR(qr).length === 0
  );
}

/**
 * Add one engine's part and its trace entry. An engine may set only its own
 * part, and only once: a second write is refused rather than overwriting.
 */
const OWNED: Record<EngineId, readonly (keyof QuestionRepresentation)[]> = {
  "EIE-01": ["format", "quantities", "target", "track"],
  "EIE-02": ["placement", "concepts"],
  "EIE-03": ["solution"],
  "EIE-04": ["verdict"],
  "EIE-05": ["explanation"],
  "EIE-06": ["complexity"],
};

export function withPart(
  qr: QuestionRepresentation,
  engine: EngineId,
  part: Partial<QuestionRepresentation>,
  trace: Omit<TraceEntry, "engine">,
): QuestionRepresentation {
  if (qr.trace.some((t) => t.engine === engine))
    throw new Error(`${engine} has already written this QR`);
  for (const key of Object.keys(part) as (keyof QuestionRepresentation)[])
    if (!OWNED[engine].includes(key)) throw new Error(`${engine} may not set ${String(key)}`);
  return { ...qr, ...part, trace: [...qr.trace, { ...trace, engine }] };
}

/** Strictest combination: derived content may use only what every input allows. */
export function inheritUses(
  ...provenances: readonly Pick<QRProvenance, "permittedUses">[]
): QRProvenance["permittedUses"] {
  const [first, ...rest] = provenances;
  if (!first) return [];
  return first.permittedUses.filter((u) => rest.every((p) => p.permittedUses.includes(u)));
}
