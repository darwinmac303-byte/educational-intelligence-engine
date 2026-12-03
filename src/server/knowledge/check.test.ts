import { describe, expect, it } from "vitest";
import { CONTENT_USES } from "../content/policy";
import { QR_CONTENT_USES } from "../engine";
import { checkKnowledge, prerequisiteCycle, type KnowledgeBase } from "./check";
import { knowledgeContext, loadKnowledge } from "./load";
import { entryContentHash } from "./hash";
import type { ConceptEdge, Formula } from "./schema";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const base = loaded.base;
const ctx = knowledgeContext();

const range = base.formulas.find((f) => f.id === "phy.proj.range")!;
const withFormula = (f: Partial<Formula>): KnowledgeBase => ({
  ...base,
  formulas: base.formulas.map((x) => (x.id === range.id ? { ...x, ...f } : x)),
});
const messages = (k: KnowledgeBase) =>
  checkKnowledge(k, ctx).issues.map((i) => `${i.id}: ${i.message}`);
const errors = (k: KnowledgeBase) =>
  checkKnowledge(k, ctx)
    .issues.filter((i) => i.severity === "error")
    .map((i) => `${i.id}: ${i.message}`);

describe("knowledge files", () => {
  it("load and pass every integrity rule", () => {
    expect(errors(base)).toEqual([]);
  });

  it("has every pilot store populated (solution bank fills from P1-M4/M5)", () => {
    expect(base.formulas.length).toBeGreaterThanOrEqual(16);
    expect(base.constants.length).toBeGreaterThan(10);
    expect(base.elements.length).toBeGreaterThan(30);
    expect(base.factCards.length).toBeGreaterThan(0);
    expect(base.misconceptions.length).toBeGreaterThan(0);
    expect(base.edges.length).toBeGreaterThan(0);
  });

  it("keeps every agent-drafted entry a draft with no effective uses yet", () => {
    const report = checkKnowledge(base, ctx);
    for (const f of [...base.formulas, ...base.subConcepts, ...base.factCards]) {
      expect(f.status).toBe("draft");
      expect(f.provenance.author).toBe("agent:claude");
      expect(report.effectiveUses.get(f.id)).toEqual([]);
    }
  });

  it("never maps an entry to JEE Advanced", () => {
    for (const f of [...base.formulas, ...base.factCards])
      expect(f.taughtIn.JEE_ADV).toBeUndefined();
  });

  it("gives a stable version hash", () => {
    const again = loadKnowledge();
    expect(again.ok && again.version).toBe(loaded.version);
  });
});

describe("engine contract", () => {
  it("uses the same content-use list as the rights policy", () => {
    expect([...QR_CONTENT_USES]).toEqual([...CONTENT_USES]);
  });
});

describe("formula rules", () => {
  it("catches a dimensionally wrong expression", () => {
    expect(errors(withFormula({ expr: "u*sin(2*theta)/g" }))).toContainEqual(
      expect.stringMatching(/phy.proj.range: expr has dimension/),
    );
  });

  it("catches an undeclared variable and an unparsable expression", () => {
    expect(errors(withFormula({ expr: "u^2*sin(2*phi)/g" }))).toContainEqual(
      expect.stringContaining("undeclared phi"),
    );
    expect(errors(withFormula({ expr: "u^2*sin(2*theta/g" }))).toContainEqual(
      expect.stringContaining("does not parse"),
    );
  });

  it("catches a bad unit and a trig function of a dimensioned quantity", () => {
    const vars = range.variables.map((v) => (v.symbol === "u" ? { ...v, unit: "furlong" } : v));
    expect(errors(withFormula({ variables: vars }))).toContainEqual(
      expect.stringContaining('unit "furlong"'),
    );
    expect(errors(withFormula({ expr: "u^2*sin(2*u)/g" }))).toContainEqual(
      expect.stringContaining("sin needs a dimensionless argument"),
    );
  });

  it("rejects a JEE Advanced map, an unknown chapter and a chapter that does not teach the concept", () => {
    expect(errors(withFormula({ taughtIn: { JEE_ADV: ["ja-phy-u01-c1"] } }))).toContainEqual(
      expect.stringContaining("JEE_ADV has no syllabus map"),
    );
    expect(errors(withFormula({ taughtIn: { CBSE: ["cbse-phy-11-c99"] } }))).toContainEqual(
      expect.stringContaining("not a CBSE chapter"),
    );
    expect(errors(withFormula({ taughtIn: { CBSE: ["constructor"] } }))).toContainEqual(
      expect.stringContaining("not a CBSE chapter"),
    );
    expect(errors(withFormula({ taughtIn: { NEET_UG: ["neet-phy-u12-c1"] } }))).toContainEqual(
      expect.stringContaining("does not teach"),
    );
  });

  it("rejects concepts of another subject and unknown concepts", () => {
    expect(errors(withFormula({ concepts: ["che.mole"] }))).toContainEqual(
      expect.stringContaining("not physics"),
    );
    expect(errors(withFormula({ concepts: ["phy.no_such_thing"] }))).toContainEqual(
      expect.stringContaining("unknown concept"),
    );
  });
});

describe("review and provenance rules", () => {
  const people = new Set(["reviewer:anita", "reviewer:ravi", "reviewer:meera"]);
  const ctxR = { ...ctx, reviewers: people };
  const errs = (k: KnowledgeBase) =>
    checkKnowledge(k, ctxR)
      .issues.filter((i) => i.severity === "error")
      .map((i) => `${i.id}: ${i.message}`);
  const review = (
    reviewer: string,
    outcome: "accept" | "reject" | "revise" = "accept",
    f: Formula = range,
    date = "2026-12-03",
  ) => ({ reviewer, outcome, date, version: f.version, contentHash: entryContentHash(f) });
  const twoAccepts = () => [review("reviewer:anita"), review("reviewer:ravi")];

  it("refuses a reviewed status without two different human accepts", () => {
    expect(errs(withFormula({ status: "reviewed", reviews: [] }))).toContainEqual(
      expect.stringContaining("two different people"),
    );
    const one = review("reviewer:anita");
    expect(errs(withFormula({ status: "approved", reviews: [one, one] }))).toContainEqual(
      expect.stringContaining("two different people"),
    );
    expect(errs(withFormula({ status: "reviewed", reviews: twoAccepts() }))).toEqual([]);
  });

  it("refuses reviews by people the owner has not appointed (review H2)", () => {
    const fabricated = [review("reviewer:a1"), review("reviewer:b2")];
    const m = errs(withFormula({ status: "approved", reviews: fabricated }));
    expect(m).toContainEqual(expect.stringContaining("reviewer:a1 is not an appointed reviewer"));
    expect(m).toContainEqual(expect.stringContaining("two different people"));
    // The real list is empty today, so no review counts yet.
    expect(errors(withFormula({ status: "reviewed", reviews: twoAccepts() }))).toContainEqual(
      expect.stringContaining("not an appointed reviewer"),
    );
  });

  it("voids reviews when the entry changes after review (review H2)", () => {
    const edited = withFormula({
      status: "approved",
      reviews: twoAccepts(),
      expr: "u^2*sin(theta)/g",
    });
    expect(errs(edited)).toContainEqual(expect.stringContaining("another version or content"));
    const bumped = withFormula({
      status: "approved",
      reviews: twoAccepts(),
      version: range.version + 1,
    });
    expect(errs(bumped)).toContainEqual(expect.stringContaining("another version or content"));
  });

  it("does not let an unresolved objection pass as reviewed or adjudicated (review M2)", () => {
    const split = [...twoAccepts(), review("reviewer:meera", "reject")];
    expect(errs(withFormula({ status: "reviewed", reviews: split }))).toContainEqual(
      expect.stringContaining("outstanding reject or revise"),
    );
    expect(errs(withFormula({ status: "adjudicated", reviews: split }))).toContainEqual(
      expect.stringContaining("owner's accept as adjudicator"),
    );
    expect(errs(withFormula({ status: "approved", reviews: split }))).toContainEqual(
      expect.stringContaining("owner's adjudication"),
    );
    expect(
      errs(withFormula({ status: "adjudicated", reviews: [...split, review("owner")] })),
    ).toEqual([]);
  });

  it("counts only each reviewer's latest outcome", () => {
    const changedMind = [
      review("reviewer:anita", "reject", range, "2026-12-01"),
      review("reviewer:anita", "accept", range, "2026-12-03"),
      review("reviewer:ravi"),
    ];
    expect(errs(withFormula({ status: "reviewed", reviews: changedMind }))).toEqual([]);
    const withdrew = [
      review("reviewer:anita", "accept", range, "2026-12-01"),
      review("reviewer:anita", "revise", range, "2026-12-03"),
      review("reviewer:ravi"),
    ];
    expect(errs(withFormula({ status: "reviewed", reviews: withdrew }))).toContainEqual(
      expect.stringContaining("two different people"),
    );
  });

  it("does not let the author review their own entry", () => {
    const ownerAuthored = { ...range, provenance: { ...range.provenance, author: "owner" } };
    const owned = withFormula({
      provenance: ownerAuthored.provenance,
      reviews: [review("owner", "accept", ownerAuthored)],
    });
    expect(errs(owned)).toContainEqual(expect.stringContaining("cannot review it"));
  });

  it("ties owner_authored provenance to the owner (review L3)", () => {
    expect(
      errs(withFormula({ provenance: { ...range.provenance, origin: "owner_authored" } })),
    ).toContainEqual(expect.stringContaining("must have the owner as author"));
  });

  it("checks the source exists and matches the origin", () => {
    expect(
      errors(withFormula({ provenance: { ...range.provenance, source: "no-such-source" } })),
    ).toContainEqual(expect.stringContaining("not in the registry"));
    expect(
      errors(withFormula({ provenance: { ...range.provenance, source: "codata-2018" } })),
    ).toContainEqual(expect.stringContaining("cannot come from a official_public source"));
  });

  it("refuses duplicate ids across stores", () => {
    const dup = { ...base, formulas: [...base.formulas, range] };
    expect(errors(dup)).toContainEqual(expect.stringContaining("duplicate id"));
  });
});

describe("concept graph", () => {
  const edge = (from: string, to: string): ConceptEdge => ({
    from,
    to,
    kind: "prerequisite",
    status: "draft",
    author: "agent:claude",
  });

  it("finds a prerequisite cycle", () => {
    expect(prerequisiteCycle([edge("a", "b"), edge("b", "c"), edge("c", "a")])).toEqual([
      "a",
      "b",
      "c",
      "a",
    ]);
    expect(prerequisiteCycle([edge("a", "b"), edge("a", "c"), edge("b", "c")])).toBeNull();
  });

  it("rejects unknown endpoints and cycles in the files", () => {
    const k = {
      ...base,
      edges: [
        ...base.edges,
        edge("phy.projectile", "phy.kinematics_1d"),
        edge("phy.nope", "phy.projectile"),
      ],
    };
    const m = messages(k);
    expect(m).toContainEqual(expect.stringContaining("prerequisite cycle"));
    expect(m).toContainEqual(expect.stringContaining("unknown concept phy.nope"));
  });

  it("rejects a human-reviewed status on an edge", () => {
    const k = {
      ...base,
      edges: [{ ...edge("che.mole", "che.solutions"), status: "approved" as const }],
    };
    expect(errors(k)).toContainEqual(expect.stringContaining("no review records"));
  });
});

describe("misconceptions, constants and elements", () => {
  it("checks a misconception's wrong expression against its formula", () => {
    const m = base.misconceptions.find((x) => x.wrongExpr)!;
    const k = {
      ...base,
      misconceptions: [{ ...m, wrongExpr: "u^2*sin(phi)/g" }],
    };
    expect(errors(k)).toContainEqual(expect.stringContaining("wrongExpr uses phi"));
    const same = { ...base, misconceptions: [{ ...m, wrongExpr: "u^2*sin(2*theta)/g" }] };
    expect(errors(same)).toContainEqual(expect.stringContaining("is the formula itself"));
  });

  it("refuses duplicate element symbols and atomic numbers", () => {
    const h = base.elements[0]!;
    const k = { ...base, elements: [...base.elements, { ...h, id: "elem.hx" }] };
    const m = errors(k);
    expect(m).toContainEqual(expect.stringContaining("listed twice"));
  });

  it("states the uncertainty of every measured constant", () => {
    for (const c of base.constants) expect(c.exact).toBe(c.uncertainty === undefined);
  });
});

describe("solution bank", () => {
  it("validates graphs and their Knowledge Layer references", () => {
    const k: KnowledgeBase = {
      ...base,
      solutionBank: [
        {
          id: "sol.test.range",
          version: 1,
          status: "draft",
          provenance: range.provenance,
          permittedUses: [],
          reviews: [],
          question: "fixture-phy-001",
          verdict: "verified",
          graph: {
            nodes: [
              { id: "u", kind: "given", inputs: [], assumes: [] },
              { id: "k", kind: "constant", ref: "phy.proj.range", inputs: [], assumes: [] },
              {
                id: "R",
                kind: "formula",
                ref: "phy.proj.nope",
                expr: "u",
                inputs: ["u"],
                assumes: [],
              },
              { id: "ans", kind: "answer", expr: "R", inputs: ["R", "ghost"], assumes: [] },
            ],
            answer: "ans",
            producedBy: { engine: "EIE-03", version: "test", knowledgeVersion: "x" },
          },
        },
      ],
    };
    const m = errors(k);
    expect(m).toContainEqual(expect.stringContaining("unknown entry phy.proj.nope"));
    expect(m).toContainEqual(expect.stringContaining("unknown input ghost"));
    expect(m).toContainEqual(expect.stringContaining("(constant) cannot cite a formulas entry"));
  });
});
