import { describe, expect, it } from "vitest";
import { loadKnowledge } from "../../knowledge/load";
import { qrId, validateQR, withPart } from "../qr/invariants";
import type { Explanation, QuestionRepresentation, Verdict } from "../qr/types";
import { solveQuestion } from "../solver/solver";
import { understand } from "../understand/understand";
import { verifySolution } from "../verifier/verify";
import { COMPOSER_VERSION, composeExplanation, formatNumber } from "./compose";
import { checkFaithfulness } from "./faithfulness";
import { EXPLANATION_MUTATIONS, explanationMutants } from "./mutate";

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb = {
  version: loaded.version,
  formulas: loaded.base.formulas,
  constants: loaded.base.constants,
  misconceptions: loaded.base.misconceptions,
};
const names = {
  formulas: kb.formulas.map((f) => f.name),
  constants: kb.constants.map((c) => c.name),
  meanings: [...new Set(kb.formulas.flatMap((f) => f.variables.map((v) => v.meaning)))],
};

function pipeline(stem: string) {
  const u = understand(stem);
  const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
  if (out.status !== "solved") throw new Error(`not solved: ${stem}`);
  const verdict = verifySolution(
    { graph: out.graph, stem, quantities: u.quantities, target: u.target },
    kb,
  );
  return { graph: out.graph, verdict };
}
function explained(stem: string) {
  const p = pipeline(stem);
  const c = composeExplanation(p.graph, p.verdict, kb);
  if (!c.ok) throw new Error(c.reason);
  return { ...p, explanation: c.explanation };
}
const STEMS = [
  "A car starts from rest and accelerates at 2 m/s^2 for 5 s. Find the distance covered.",
  "A car accelerates from 10 m/s to 20 m/s in 5 s. Find the acceleration.",
  "A ball is projected at 20 m/s at 30° above the horizontal. Find the range. Take g = 10 m/s^2.",
  "Find the escape speed from a planet of mass 6e24 kg and radius 6.4e6 m.",
  "Find the root of the quadratic with a = 2, b = 3, c = -2 given by the + sign of the quadratic formula.",
  "How many moles are present in 36 g of water? Take molar mass 18 g/mol.",
];

describe("EIE-05 composer", () => {
  it("refuses anything but a verified solution", () => {
    const p = pipeline(STEMS[0]!);
    const unverified: Verdict = { ...p.verdict, status: "unverified" };
    expect(composeExplanation(p.graph, unverified, kb).ok).toBe(false);
    expect(composeExplanation(p.graph, undefined, kb).ok).toBe(false);
  });

  it("writes a cited step for every node and is never authoritative", () => {
    const { graph, explanation } = explained(STEMS[0]!);
    expect(explanation.authoritative).toBe(false);
    const firsts = new Set(explanation.steps.map((s) => s.nodes[0]));
    for (const n of graph.nodes) expect(firsts.has(n.id)).toBe(true);
    expect(explanation.steps.at(-1)!.text).toBe("So the displacement is 25 m.");
  });

  it("brackets values so powers, powers of ten and unary minus read correctly", () => {
    const { explanation } = explained(
      "A car starts from rest and accelerates at 1.5 m/s^2 for 10 s. Find the distance covered.",
    );
    expect(explanation.steps.map((s) => s.text).join(" ")).toContain("(10)^2");
    const q = explained(STEMS[4]!)
      .explanation.steps.map((s) => s.text)
      .join(" ");
    expect(q).toContain("-(3)");
    expect(formatNumber(6.674e-11)).toBe("6.674 × 10^-11");
    expect(formatNumber(0.5)).toBe("0.5");
  });

  it("passes the QR invariants, written after EIE-03 and EIE-04", () => {
    const stem = STEMS[1]!;
    const u = understand(stem);
    const { graph, verdict, explanation } = explained(stem);
    const base: QuestionRepresentation = {
      qrVersion: 1,
      id: qrId(stem),
      text: { stem },
      track: "CBSE",
      quantities: u.quantities,
      target: u.target,
      concepts: [],
      provenance: {
        source: "eie-test",
        tier: "internal",
        permittedUses: ["store", "display"],
        aiGenerated: false,
      },
      trace: [],
    };
    const used = { outcome: "ok" as const, used: [] };
    let qr = withPart(base, "EIE-03", { solution: graph }, { version: "t", ...used });
    qr = withPart(qr, "EIE-04", { verdict }, { version: "t", ...used });
    qr = withPart(qr, "EIE-05", { explanation }, { version: COMPOSER_VERSION, ...used });
    expect(validateQR(qr)).toEqual([]);
    // The same explanation on an unverified solution breaks the invariants.
    expect(
      validateQR({ ...qr, verdict: { ...verdict, status: "unverified" } }).length,
    ).toBeGreaterThan(0);
  });
});

describe("EIE-05 faithfulness checker", () => {
  it("finds every composed explanation faithful", () => {
    for (const stem of STEMS) {
      const { graph, explanation } = explained(stem);
      expect(checkFaithfulness(explanation, graph, kb).problems, stem).toEqual([]);
    }
  });

  it("catches every planted unfaithfulness on these stems", () => {
    const seen = new Set<string>();
    for (const stem of STEMS) {
      const { graph, explanation } = explained(stem);
      for (const m of explanationMutants(explanation, graph, names)) {
        seen.add(m.kind);
        expect(checkFaithfulness(m.explanation, graph, kb).faithful, `${m.kind}: ${m.note}`).toBe(
          false,
        );
      }
    }
    for (const k of EXPLANATION_MUTATIONS)
      if (k !== "constant_name_swapped") expect(seen.has(k), k).toBe(true);
  });

  it("rejects hand-written unfaithful explanations", () => {
    const { graph, explanation } = explained(STEMS[0]!);
    const tweak = (i: number, text: string): Explanation => ({
      ...explanation,
      steps: explanation.steps.map((s, j) => (j === i ? { ...s, text } : s)),
    });
    const law = explanation.steps.findIndex((s) => s.text.startsWith("Use "));
    const bad = [
      // A wrong law under the right name.
      tweak(law, explanation.steps[law]!.text.replace("a × t^2 / 2", "a × t^2")),
      // The right number with the wrong unit.
      tweak(explanation.steps.length - 1, "So the displacement is 25 km."),
      // The answer stated as another quantity.
      tweak(explanation.steps.length - 1, "So the final velocity is 25 m."),
      // A number nobody computed.
      tweak(0, `${explanation.steps[0]!.text} It moves for 7 s in all.`),
    ];
    for (const e of bad) expect(checkFaithfulness(e, graph, kb).faithful).toBe(false);
  });

  // Escapes found by the independent review of eie-05-faith/1, kept as regressions.
  it("rejects the review's escapes: free text, wrong working, other notations", () => {
    const { graph, explanation } = explained(STEMS[0]!);
    const n = explanation.steps.length;
    const law = explanation.steps.findIndex((s) => s.text.startsWith("Use "));
    const lawText = explanation.steps[law]!.text;
    const tweak = (i: number, text: string, nodes?: string[]): Explanation => ({
      ...explanation,
      steps: explanation.steps.map((s, j) => (j === i ? { text, nodes: nodes ?? s.nodes } : s)),
    });
    const sub = (expr: string) =>
      tweak(
        law,
        lawText.replace(/Substituting, s = .+ = 25 m/, `Substituting, s = ${expr} = 25 m`),
      );
    const bad: [string, Explanation][] = [
      [
        "misconception with a wrong answer",
        {
          ...explanation,
          misconceptions: ["A common mistake: thinking s = u t + a t^2. In fact s = 50 m here."],
        },
      ],
      ["values in the wrong places", sub("2 × 5 + 0 × (5)^2 / 2")],
      ["values swapped", sub("5 × 0 + 5 × (2)^2 / 2")],
      ["wrong exponent", sub("0 × 5 + 2 × (5)^9 / 2")],
      ["law outside 'Use'", tweak(law, lawText.replace(/^Use [^:]+:/, "Apply the law"))],
      ["negated name", tweak(law, `Do not ${lawText[0]!.toLowerCase()}${lawText.slice(1)}`)],
      ["e-notation", tweak(n - 1, "So the displacement is 25 m, i.e. 2.5e2 m.")],
      ["number attached to a letter", tweak(n - 1, "So the displacement is 25 m after 7s.")],
      ["free text", tweak(0, "Then the car stops and reverses.")],
      ["negation", tweak(n - 1, "So the displacement is 25 m. It is not 25 m.")],
      ["deceleration", tweak(n - 1, "So the displacement is 25 m (a deceleration).")],
      ["empty step", { ...explanation, steps: [{ text: "", nodes: [] }, ...explanation.steps] }],
      ["repeated step", { ...explanation, steps: [explanation.steps[0]!, ...explanation.steps] }],
      ["introduced without stating it", tweak(0, "The car is already moving.")],
      ["unicode minus", tweak(n - 1, "So the displacement is −25 m.")],
      ["extra digits", tweak(n - 1, "So the displacement is 25.01 m.")],
      ["hours", tweak(0, `${explanation.steps[0]!.text} i.e. 5 hours.`)],
    ];
    // The formula step moved before its inputs, citing only its own node.
    const moved = explanation.steps[law]!;
    bad.push([
      "formula before its inputs",
      {
        ...explanation,
        steps: [
          { text: moved.text, nodes: [moved.nodes[0]!] },
          ...explanation.steps.filter((_, j) => j !== law),
        ],
      },
    ]);
    for (const [what, e] of bad) expect(checkFaithfulness(e, graph, kb).faithful, what).toBe(false);

    const range = explained(STEMS[2]!);
    const rl = range.explanation.steps.findIndex((s) => s.text.startsWith("Use "));
    const swapped = range.explanation.steps[rl]!.text.replace("sin(", "cos(");
    expect(
      checkFaithfulness(
        {
          ...range.explanation,
          steps: range.explanation.steps.map((s, j) => (j === rl ? { ...s, text: swapped } : s)),
        },
        range.graph,
        kb,
      ).faithful,
    ).toBe(false);

    // A value below 10^-12 written as 0 (the second review's escape).
    const e = explained(
      "An electron of mass 9.1e-31 kg has an acceleration of 2 m/s^2. Find the net force on it.",
    );
    const zeroed: Explanation = {
      ...e.explanation,
      steps: e.explanation.steps.map((s) => ({
        ...s,
        text: s.text.replace(/\(?\d+(?:\.\d+)? × 10\^-?\d+\)?/g, "0"),
      })),
    };
    expect(zeroed.steps.map((s) => s.text).join(" ")).not.toContain("10^");
    expect(checkFaithfulness(zeroed, e.graph, kb).faithful).toBe(false);
    expect(checkFaithfulness(e.explanation, e.graph, kb).faithful).toBe(true);
    // Never authoritative; numbers are written one way only.
    expect(checkFaithfulness({ ...explanation, authoritative: true }, graph, kb).faithful).toBe(
      false,
    );
    expect(
      checkFaithfulness(tweak(n - 1, "So the displacement is 025 m."), graph, kb).faithful,
    ).toBe(false);

    const esc = explained(STEMS[3]!);
    const last = esc.explanation.steps.length - 1;
    expect(
      checkFaithfulness(
        {
          ...esc.explanation,
          steps: esc.explanation.steps.map((s, j) =>
            j === last ? { ...s, text: "So the escape speed is 1 × 10^4 m/s." } : s,
          ),
        },
        esc.graph,
        kb,
      ).faithful,
    ).toBe(false);
  });
});
