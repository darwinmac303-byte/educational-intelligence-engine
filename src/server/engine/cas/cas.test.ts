import { describe, expect, it } from "vitest";
import { evaluate } from "../expr/evaluate";
import { parse } from "../expr/parser";
import { inHouseEngine as E, printExpression } from "./index";
import { polyCoefficients, polyRealRoots, quadrature, scanRoots } from "./numeric";

const val = (expr: string, scope: Record<string, number>) => evaluate(expr, scope);

describe("in-house symbolic engine (ADR-029)", () => {
  it.each([
    ["x^3", 2, 12],
    ["sin(x)*x", 1, Math.cos(1) + Math.sin(1)],
    ["ln(x^2+1)", 2, 4 / 5],
    ["log(x)", 10, 1 / (10 * Math.LN10)],
    ["x^x", 2, 4 * (Math.log(2) + 1)],
    ["2^x", 3, 8 * Math.LN2],
    ["u0*x+0.5*a0*x^2", 2, NaN], // value depends on u0, a0: checked separately below
  ])("differentiates %s", (f, x, want) => {
    const r = E.differentiate(f, "x");
    expect(r.ok).toBe(true);
    if (!r.ok || Number.isNaN(want)) return;
    expect(val(r.value, { x })).toBeCloseTo(want, 9);
  });

  it("treats other symbols as constants when differentiating", () => {
    const r = E.differentiate("u0*x+0.5*a0*x^2", "x");
    expect(r.ok && val(r.value, { x: 2, u0: 3, a0: 4 })).toBeCloseTo(3 + 4 * 2, 12);
  });

  it("abstains on functions without a derivative rule", () => {
    expect(E.differentiate("floor(x)", "x").ok).toBe(false);
    expect(E.differentiate("x +", "x").ok).toBe(false);
  });

  it.each([
    "x^2+3*x+2",
    "1/(2*x+3)",
    "cos(3*x)",
    "4/(9+x^2)",
    "sqrt(x)",
    "exp(-2*x+1)",
    "(2*x+1)^3",
    "u0+a0*x",
  ])("integrates %s and the result differentiates back", (f) => {
    const r = E.antiderivative(f, "x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const back = E.differentiate(r.value, "x");
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const eq = E.equivalent(back.value, f, { x: [0.2, 3], u0: [0.5, 2], a0: [0.5, 2] });
    expect(eq.ok && eq.value).toBe("equivalent");
  });

  it("abstains instead of guessing an antiderivative", () => {
    const r = E.antiderivative("x*exp(x)", "x");
    expect(r).toEqual({ ok: false, reason: "no antiderivative in the table" });
  });

  it("computes definite integrals and refuses non-finite integrands", () => {
    const r = E.definiteIntegral("sqrt(4-x^2)", "x", 0, 2);
    expect(r.ok && r.value).toBeCloseTo(Math.PI, 6);
    expect(E.definiteIntegral("1/x", "x", -1, 1).ok).toBe(false);
    expect(E.definiteIntegral("x", "x", 0, Infinity).ok).toBe(false);
  });

  it("solves polynomials completely and other equations on an interval", () => {
    const p = E.solve("x^3-6*x^2+11*x-6", "x");
    expect(p.ok && p.value).toEqual({ roots: [1, 2, 3], complete: true });
    expect(E.solve("x^2+1", "x")).toMatchObject({ ok: true, value: { roots: [], complete: true } });
    const s = E.solve("sin(x)-0.5", "x", [0, 3.2]);
    expect(s.ok && s.value.complete).toBe(false);
    expect(s.ok && s.value.roots.length).toBe(2);
    expect(s.ok && s.value.roots[0]).toBeCloseTo(Math.PI / 6, 9);
  });

  it("does not report a pole as a root", () => {
    expect(E.solve("1/(x-1)", "x", [0, 2])).toMatchObject({ ok: true, value: { roots: [] } });
  });

  it("finds limits numerically and abstains when there is none", () => {
    expect(E.limit("sin(x)/x", "x", 0)).toMatchObject({ ok: true, value: 1 });
    const e = E.limit("(1+1/x)^x", "x", "inf");
    expect(e.ok && e.value).toBeCloseTo(Math.E, 6);
    expect(E.limit("abs(x)/x", "x", 0).ok).toBe(false);
    expect(E.limit("abs(x)/x", "x", 0, "right")).toMatchObject({ ok: true, value: 1 });
  });

  it("tests equivalence including domain mismatches", () => {
    expect(E.equivalent("(x+1)^2", "x^2+2*x+1", { x: [-3, 3] })).toMatchObject({
      value: "equivalent",
    });
    // ln(x^2) = 2 ln(x) only for x > 0: the dangerous "wrongly equal" case.
    expect(E.equivalent("ln(x^2)", "2*ln(x)", { x: [-3, 3] })).toMatchObject({
      value: "not_equivalent",
    });
    expect(E.equivalent("(a+b)^2", "a^2+b^2")).toMatchObject({ value: "not_equivalent" });
  });

  it("rejects over-long input without parsing it", () => {
    expect(E.differentiate("x+".repeat(1500) + "x", "x")).toEqual({
      ok: false,
      reason: "expression too long",
    });
  });
});

describe("CAS regressions from the independent review", () => {
  it("does not return aliased definite integrals or step over poles", () => {
    expect(E.definiteIntegral("sin(100*x)^2", "x", 0, Math.PI).ok).toBe(false);
    expect(E.definiteIntegral("1/(x-0.3)", "x", 0, 1).ok).toBe(false);
    expect(E.definiteIntegral("1/(x-0.3)^2", "x", 0, 1).ok).toBe(false);
  });

  it("does not return limits that do not exist", () => {
    expect(E.limit("sin(pi*x)", "x", "inf").ok).toBe(false);
    expect(E.limit("cos(2*pi*x)", "x", "inf").ok).toBe(false);
    expect(E.limit("sin(pi/x)", "x", 0).ok).toBe(false);
  });

  it("finds repeated roots and keeps tiny ones", () => {
    expect(E.solve("(x-1)^3", "x")).toMatchObject({
      ok: true,
      value: { roots: [1], complete: true },
    });
    expect(E.solve("(x-1)^2*(x-2)", "x")).toMatchObject({ value: { roots: [1, 2] } });
    expect(E.solve("x - 5e-10", "x")).toMatchObject({ value: { roots: [5e-10] } });
  });

  it("refuses other free variables and honours the interval for polynomials", () => {
    expect(E.solve("x^2 - a", "x").ok).toBe(false);
    expect(E.limit("a/x", "x", "inf").ok).toBe(false);
    expect(E.solve("x^2-2", "x", [0, 1])).toMatchObject({ value: { roots: [] } });
  });
});

describe("CAS regressions from the re-review", () => {
  it("does not merge close distinct roots into one", () => {
    const r = E.solve("(x-1)^2*(x-1.0001)", "x");
    expect(r.ok && r.value.roots.length === 1).toBe(false);
  });

  it("keeps a small leading coefficient that is not cancellation noise", () => {
    const r = E.solve("1e-9*x^2 - x + 1000000", "x");
    expect(r.ok && r.value.roots.length).toBe(2);
    expect(E.solve("(x+1)^2-x^2", "x")).toMatchObject({ value: { roots: [-0.5] } });
  });
});

describe("CAS numeric helpers", () => {
  it("recovers polynomial coefficients and refuses non-polynomials", () => {
    expect(polyCoefficients(parse("(x-1)*(x+2)"), "x", 2)).toEqual([-2, 1, 1]);
    expect(polyCoefficients(parse("sin(x)"), "x", 3)).toBeUndefined();
  });

  it("finds real roots of higher-degree polynomials", () => {
    expect(polyRealRoots([-6, 11, -6, 1])).toEqual([1, 2, 3]);
    expect(polyRealRoots([4, 0, -5, 0, 1])).toEqual([-2, -1, 1, 2]);
    expect(polyRealRoots([1, 0, 1])).toEqual([]);
  });

  it("integrates and scans for roots", () => {
    expect(quadrature(Math.sin, 0, Math.PI)).toBeCloseTo(2, 9);
    expect(quadrature(() => NaN, 0, 1)).toBeUndefined();
    expect(scanRoots((t) => t * t - 2, 0, 3)[0]).toBeCloseTo(Math.SQRT2, 12);
  });

  it("prints expressions that parse back to the same function", () => {
    for (const s of ["-(x+1)^2", "2^(-x)", "a-(b-c)", "x/(y*z)", "(-2)^y*3"]) {
      const printed = printExpression(parse(s));
      const scope = { x: 0.7, y: 3, z: 2.1, a: 1.1, b: 0.4, c: 2.2 };
      expect(val(printed, scope)).toBeCloseTo(val(s, scope), 12);
    }
  });
});
