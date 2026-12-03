import { describe, expect, it } from "vitest";
import { equivalent } from "./symbolic";
import { verifyAnswer } from "./verify";

const text = (t: string) => ({ type: "text", text: t }) as const;
const choice = (...s: string[]) => ({ type: "choice", selected: s }) as const;

describe("symbolic equivalence", () => {
  it("recognises algebraically equal expressions", () => {
    expect(equivalent("(x+1)^2", "x^2 + 2x + 1")).toBe("equivalent");
    expect(equivalent("sin(x)^2 + cos(x)^2", "1")).toBe("equivalent");
    expect(equivalent("2 sin(x) cos(x)", "sin(2x)")).toBe("equivalent");
  });
  it("distinguishes different expressions", () => {
    expect(equivalent("(x+1)^2", "x^2 + 1")).toBe("not_equivalent");
    expect(equivalent("x/y", "y/x")).toBe("not_equivalent");
  });
  it("is undetermined when nothing can be evaluated", () => {
    expect(equivalent("sqrt(x)", "sqrt(x)", { domains: { x: [-5, -1] } })).toBe("undetermined");
  });
});

describe("verifyAnswer", () => {
  it("checks single and multiple choice", () => {
    expect(verifyAnswer({ type: "mcq_single", correct: "B" }, choice("b")).status).toBe("correct");
    expect(verifyAnswer({ type: "mcq_single", correct: "B" }, choice("A")).status).toBe(
      "incorrect",
    );
    expect(verifyAnswer({ type: "mcq_single", correct: "B" }, choice("A", "B")).status).toBe(
      "unparseable",
    );
    expect(verifyAnswer({ type: "mcq_multi", correct: ["A", "C"] }, choice("C", "A")).status).toBe(
      "correct",
    );
    expect(verifyAnswer({ type: "mcq_multi", correct: ["A", "C"] }, choice("A")).status).toBe(
      "incorrect",
    );
    expect(verifyAnswer({ type: "mcq_multi", correct: ["A", "C"] }, text("a, c")).status).toBe(
      "correct",
    );
  });

  it("checks integers; a non-integer entry is wrong", () => {
    expect(verifyAnswer({ type: "integer", value: 12 }, text("12")).status).toBe("correct");
    expect(verifyAnswer({ type: "integer", value: 12 }, text("11.6")).status).toBe("incorrect");
    expect(verifyAnswer({ type: "integer", value: 11.5 }, text("12")).status).toBe("correct");
    expect(verifyAnswer({ type: "integer", value: 12 }, text("13")).status).toBe("incorrect");
    expect(verifyAnswer({ type: "integer", value: 12 }, text("twelve")).status).toBe("unparseable");
  });

  it("checks numerical answers within tolerance", () => {
    const key = { type: "numerical", value: 9.81, tolerance: { rel: 0.01 } } as const;
    expect(verifyAnswer(key, text("9.8")).status).toBe("correct");
    expect(verifyAnswer(key, text("10.2")).status).toBe("incorrect");
    expect(verifyAnswer(key, text("1,000")).status).toBe("incorrect");
  });

  it("checks numerical answers with units", () => {
    const key = { type: "numerical", value: 20, unit: "m/s" } as const;
    expect(verifyAnswer(key, text("72 km/h")).status).toBe("correct");
    expect(verifyAnswer(key, text("20")).status).toBe("correct");
    expect(verifyAnswer(key, text("20 m")).status).toBe("incorrect");
    expect(verifyAnswer(key, text("20 m")).detail).toMatch(/dimension/);
    expect(verifyAnswer(key, text("2000 cm/s")).status).toBe("correct");
  });

  it("checks expressions symbolically", () => {
    const key = { type: "expression", expr: "x^2 - 1" } as const;
    expect(verifyAnswer(key, text("(x-1)(x+1)")).status).toBe("correct");
    expect(verifyAnswer(key, text("x^2 + 1")).status).toBe("incorrect");
    expect(verifyAnswer(key, text("x^2 -")).status).toBe("unparseable");
  });
});
