import { describe, expect, it } from "vitest";
import {
  inheritUses,
  solutionHash,
  qrId,
  showableAsCorrect,
  validateGraph,
  validateQR,
  withPart,
} from "./invariants";
import { qrSchema, type QuestionRepresentation, type SolutionGraph } from "./types";

const STEM =
  "A ball is thrown at 20 m/s at 30° above the horizontal. Find its range (g = 9.8 m/s²).";

const graph = (): SolutionGraph => ({
  nodes: [
    { id: "u", kind: "given", inputs: [], value: 20, unit: "m/s", assumes: [] },
    { id: "theta", kind: "given", inputs: [], value: Math.PI / 6, unit: "rad", assumes: [] },
    { id: "g", kind: "given", inputs: [], value: 9.8, unit: "m/s^2", assumes: [] },
    {
      id: "R",
      kind: "formula",
      ref: "phy.proj.range",
      expr: "u^2*sin(2*theta)/g",
      inputs: ["u", "theta", "g"],
      assumes: ["no air resistance"],
    },
    { id: "ans", kind: "answer", expr: "R", inputs: ["R"], assumes: [] },
  ],
  answer: "ans",
  producedBy: { engine: "EIE-03", version: "test", knowledgeVersion: "test" },
});

const base = (): QuestionRepresentation =>
  qrSchema.parse({
    qrVersion: 1,
    id: qrId(STEM),
    text: { stem: STEM },
    track: "JEE_MAIN",
    provenance: {
      source: "synthetic-fixtures",
      tier: "synthetic",
      permittedUses: ["store", "display"],
      aiGenerated: false,
    },
  });

const verified = (): QuestionRepresentation => ({
  ...base(),
  solution: graph(),
  verdict: {
    status: "verified",
    by: "EIE-04",
    version: "test",
    solutionHash: solutionHash(graph()),
    checks: [
      { method: "recompute_independent", outcome: "pass" },
      { method: "dimensional_analysis", outcome: "pass" },
    ],
  },
});

describe("qrId", () => {
  it("ignores whitespace differences and option order", () => {
    expect(qrId("a  b\n c")).toBe(qrId("a b c"));
    expect(qrId("q", { A: "1", B: "2" })).toBe(qrId("q", { B: "2", A: "1" }));
    expect(qrId("q", { A: "1" })).not.toBe(qrId("q", { A: "2" }));
  });
});

describe("validateGraph", () => {
  it("accepts a well-formed graph", () => {
    expect(validateGraph(graph())).toEqual([]);
  });

  it("finds unknown inputs, missing refs, free variables and duplicates", () => {
    const g = graph();
    const bad: SolutionGraph = {
      ...g,
      nodes: [
        ...g.nodes.filter((n) => n.id !== "R"),
        {
          id: "R",
          kind: "formula",
          expr: "u^2*sin(2*phi)/g",
          inputs: ["u", "g", "ghost"],
          assumes: [],
        },
        { id: "u", kind: "given", inputs: [], assumes: [] },
      ],
    };
    const msgs = validateGraph(bad).map((p) => p.message);
    expect(msgs).toContain("duplicate id u");
    expect(msgs).toContain("unknown input ghost");
    expect(msgs).toContain("formula node needs a Knowledge Layer ref");
    expect(msgs).toContain("expr uses phi, which is not an input");
  });

  it("finds a cycle and a missing or wrong answer node", () => {
    const cyc: SolutionGraph = {
      ...graph(),
      nodes: [
        { id: "a", kind: "compute", expr: "b", inputs: ["b"], assumes: [] },
        { id: "b", kind: "compute", expr: "a", inputs: ["a"], assumes: [] },
      ],
      answer: "a",
    };
    const msgs = validateGraph(cyc).map((p) => p.message);
    expect(msgs).toContain("cycle in solution graph");
    expect(msgs).toContain("answer node a has kind compute");
  });

  it("accepts a formula solved for its own node by an equation, and checks it", () => {
    const base = (
      equation: string,
      extra: Partial<SolutionGraph["nodes"][number]> = {},
    ): SolutionGraph => ({
      nodes: [
        { id: "s", kind: "given", inputs: [], value: 50, unit: "m", assumes: [] },
        { id: "a", kind: "given", inputs: [], value: 4, unit: "m/s^2", assumes: [] },
        {
          id: "t",
          kind: "formula",
          ref: "phy.kin.s_from_u_a_t",
          equation,
          inputs: ["s", "a"],
          assumes: [],
          ...extra,
        },
        { id: "ans", kind: "answer", expr: "t", inputs: ["t"], assumes: [] },
      ],
      answer: "ans",
      producedBy: { engine: "EIE-03", version: "t", knowledgeVersion: "t" },
    });
    expect(validateGraph(base("s - (a*t^2/2)"))).toEqual([]);
    const msgs = [
      ...validateGraph(base("s - a")),
      ...validateGraph(base("s - (a*t^2/2) + q")),
      ...validateGraph(base("s - (a*t^2/2)", { expr: "s" })),
      ...validateGraph(base("s - (a*t^2/2)", { kind: "compute" })),
    ].map((p) => p.message);
    expect(msgs).toContain("equation does not contain t");
    expect(msgs).toContain("equation uses q, which is not an input");
    expect(msgs).toContain("a node has an expr or an equation, not both");
    expect(msgs).toContain("only a formula node may be given by an equation");
  });

  it("refuses inputs on given nodes", () => {
    const g = graph();
    g.nodes[0] = { ...g.nodes[0]!, inputs: ["g"] };
    expect(validateGraph(g).map((p) => p.message)).toContain("given node takes no inputs");
  });
});

describe("validateQR and showableAsCorrect", () => {
  it("accepts a verified QR with two independent passing checks", () => {
    expect(validateQR(verified())).toEqual([]);
    expect(showableAsCorrect(verified())).toBe(true);
  });

  it("refuses verified with one method, or with a failing check", () => {
    const one = verified();
    one.verdict!.checks.splice(1, 1, { method: "recompute_independent", outcome: "pass" });
    expect(validateQR(one).map((p) => p.message)).toContain(
      "verified needs at least two passing checks by different methods",
    );
    expect(showableAsCorrect(one)).toBe(false);
    const failing = verified();
    failing.verdict!.checks.push({ method: "limiting_case", outcome: "fail" });
    expect(validateQR(failing).map((p) => p.message)).toContain("verified with a failing check");
  });

  it("is never shown as correct when unverified, or when display is not permitted", () => {
    const unverified = {
      ...verified(),
      verdict: { ...verified().verdict!, status: "unverified" as const },
    };
    expect(showableAsCorrect(unverified)).toBe(false);
    const noDisplay = verified();
    noDisplay.provenance = { ...noDisplay.provenance, permittedUses: ["store"] };
    expect(showableAsCorrect(noDisplay)).toBe(false);
  });

  it("refuses an explanation without a verified verdict or citing unknown nodes", () => {
    const qr = {
      ...base(),
      solution: graph(),
      explanation: {
        steps: [{ text: "x", nodes: ["nope"] }],
        misconceptions: [],
        authoritative: false,
      },
    };
    const msgs = validateQR(qr).map((p) => p.message);
    expect(msgs).toContain("explanations need a verified solution");
    expect(msgs).toContain("cites unknown node nope");
  });

  it("detects a tampered id and AI content marked displayable", () => {
    const qr = { ...verified(), id: qrId("something else") };
    expect(validateQR(qr).map((p) => p.message)).toContain("id does not match the text");
    const ai = verified();
    ai.provenance = { ...ai.provenance, aiGenerated: true };
    expect(validateQR(ai).map((p) => p.path)).toContain("provenance");
    expect(showableAsCorrect(ai)).toBe(false);
  });

  it("refuses refuted without a failing check and classified without a chapter", () => {
    const qr: QuestionRepresentation = {
      ...base(),
      verdict: {
        status: "refuted",
        by: "EIE-04",
        version: "t",
        solutionHash: "0".repeat(64),
        checks: [],
      },
      placement: {
        track: "JEE_MAIN",
        status: "classified",
        subject: "physics",
        chapter: null,
        topic: null,
        advisory: true,
      },
    };
    const msgs = validateQR(qr).map((p) => p.message);
    expect(msgs).toContain("refuted needs a failing check");
    expect(msgs).toContain("classified without a chapter");
  });
});

describe("value-establishing checks and graph binding (review H1)", () => {
  it("refuses verified on dimensions and validity alone, even for a wrong value", () => {
    const g = graph();
    const wrong: SolutionGraph = {
      ...g,
      nodes: [
        ...g.nodes.filter((n) => n.id !== "ans"),
        { id: "ans", kind: "answer", expr: "R", inputs: ["R"], value: 999, assumes: [] },
      ],
    };
    const qr: QuestionRepresentation = {
      ...verified(),
      solution: wrong,
      verdict: {
        ...verified().verdict!,
        solutionHash: solutionHash(wrong),
        checks: [
          { method: "dimensional_analysis", outcome: "pass" },
          { method: "validity_conditions", outcome: "pass" },
        ],
      },
    };
    expect(validateQR(qr).map((p) => p.message)).toContain(
      "verified needs a passing check that establishes the value",
    );
    expect(showableAsCorrect(qr)).toBe(false);
  });

  it("voids the verdict when the graph changes after verification", () => {
    const qr = verified();
    const swapped = graph();
    swapped.nodes[0] = { ...swapped.nodes[0]!, value: 25 };
    const tampered = { ...qr, solution: swapped };
    expect(validateQR(tampered).map((p) => p.message)).toContain(
      "verdict was given for a different solution graph",
    );
    expect(showableAsCorrect(tampered)).toBe(false);
  });

  it("hashes graphs independently of key order and undefined keys", () => {
    const g = graph();
    const withUndefined = { ...g, nodes: g.nodes.map((n) => ({ ...n, note: undefined })) };
    expect(solutionHash(withUndefined)).toBe(solutionHash(g));
    const reordered = { producedBy: g.producedBy, answer: g.answer, nodes: g.nodes };
    expect(solutionHash(reordered)).toBe(solutionHash(g));
  });

  it("refuses an answer node not derived from anything", () => {
    const g = graph();
    g.nodes[4] = { id: "ans", kind: "answer", inputs: [], value: 999, assumes: [] };
    expect(validateGraph(g).map((p) => p.message)).toContain(
      "answer node must be derived from at least one input",
    );
  });
});

describe("withPart and inheritUses", () => {
  it("counts an empty write (abstention) as the engine's one write", () => {
    const once = withPart(base(), "EIE-05", {}, { version: "t", outcome: "abstained", used: [] });
    expect(() =>
      withPart(once, "EIE-05", {}, { version: "t", outcome: "abstained", used: [] }),
    ).toThrow(/already written/);
  });

  it("lets an engine write only its own part, once", () => {
    const qr = withPart(
      base(),
      "EIE-03",
      { solution: graph() },
      { version: "t", outcome: "ok", used: [] },
    );
    expect(qr.solution).toBeDefined();
    expect(qr.trace.map((t) => t.engine)).toEqual(["EIE-03"]);
    expect(() =>
      withPart(qr, "EIE-03", { solution: graph() }, { version: "t", outcome: "ok", used: [] }),
    ).toThrow(/already written/);
    expect(() =>
      withPart(
        base(),
        "EIE-03",
        { verdict: verified().verdict! },
        { version: "t", outcome: "ok", used: [] },
      ),
    ).toThrow(/may not set verdict/);
  });

  it("keeps only the uses every input allows", () => {
    expect(
      inheritUses(
        { permittedUses: ["store", "display", "derive_questions"] },
        { permittedUses: ["store", "derive_questions"] },
        { permittedUses: ["derive_questions", "store", "ai_training"] },
      ),
    ).toEqual(["store", "derive_questions"]);
    expect(inheritUses()).toEqual([]);
  });
});
