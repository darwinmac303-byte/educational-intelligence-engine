import { describe, expect, it } from "vitest";
import { evaluate } from "./expr/evaluate";
import { ExprError, freeVariables, parse } from "./expr/parser";

describe("expression parser and evaluator", () => {
  it.each([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["2^3^2", 512],
    ["-2^2", -4],
    ["2(3+4)", 14],
    ["3pi", 3 * Math.PI],
    ["sqrt(16) + abs(-3)", 7],
    ["sin(pi/2)", 1],
    ["log(1000)", 3],
    ["ln(e)", 1],
    ["1.5e3", 1500],
    ["6.02e23 / 6.02e23", 1],
    ["2 × 3 ÷ 4", 1.5],
    ["10 − 4", 6],
  ])("evaluates %s", (src, expected) => {
    expect(evaluate(src)).toBeCloseTo(expected, 10);
  });

  it("uses scope variables and implicit multiplication between them", () => {
    expect(evaluate("2 x y", { x: 3, y: 4 })).toBe(24);
    expect(evaluate("m*g*h", { m: 2, g: 9.8, h: 10 })).toBeCloseTo(196);
  });

  it("rejects unsafe or malformed input instead of executing it", () => {
    for (const bad of [
      "process.exit()",
      "constructor",
      "1 +",
      "(1 + 2",
      "alert(1)",
      "a;b",
      "`x`",
      "sin x",
      "2 3",
      "",
    ]) {
      expect(() => evaluate(bad), bad).toThrow(ExprError);
    }
  });

  it("rejects unknown variables, division by zero and non-finite results", () => {
    expect(() => evaluate("x + 1")).toThrow(ExprError);
    expect(() => evaluate("1/0")).toThrow(ExprError);
    expect(() => evaluate("sqrt(-1)")).toThrow(ExprError);
  });

  it("bounds input length and nesting depth", () => {
    expect(() => parse("1+".repeat(2000) + "1")).toThrow(ExprError);
    expect(() => parse("(".repeat(200) + "1" + ")".repeat(200))).toThrow(ExprError);
  });

  it("accepts ** as a power operator", () => {
    expect(evaluate("2 ** 3")).toBe(8);
  });

  it("lists free variables without constants", () => {
    expect([...freeVariables(parse("a*x^2 + b*x + pi"))].sort()).toEqual(["a", "b", "x"]);
  });
});
