import { describe, expect, it } from "vitest";
import { roundHalfAwayFromZero, significantFigures, withinTolerance } from "./numeric";
import { parseQuantity, parseUnit, sameDimension } from "./units";

describe("units", () => {
  it("converts prefixed and compound units to SI", () => {
    expect(parseUnit("km").scale).toBe(1000);
    expect(parseUnit("km/h").scale).toBeCloseTo(1000 / 3600);
    expect(parseUnit("g").scale).toBeCloseTo(1e-3);
    expect(parseUnit("mA").scale).toBeCloseTo(1e-3);
    expect(parseUnit("eV").scale).toBeCloseTo(1.602176634e-19, 25);
  });

  it("checks dimensions", () => {
    expect(sameDimension(parseUnit("N").dim, parseUnit("kg m/s^2").dim)).toBe(true);
    expect(sameDimension(parseUnit("J").dim, parseUnit("N m").dim)).toBe(true);
    expect(sameDimension(parseUnit("J/(mol K)").dim, parseUnit("J mol^-1 K^-1").dim)).toBe(true);
    expect(sameDimension(parseUnit("W").dim, parseUnit("J").dim)).toBe(false);
  });

  it("parses quantities with scientific notation", () => {
    const q = parseQuantity("3 × 10^8 m/s");
    expect(q.si).toBeCloseTo(3e8);
    expect(parseQuantity("72 km/h").si).toBeCloseTo(20);
    expect(parseQuantity("1.6e-19 C").si).toBeCloseTo(1.6e-19, 25);
  });

  it("rejects unknown units", () => {
    expect(() => parseUnit("furlong")).toThrow();
  });
});

describe("numeric helpers", () => {
  it("applies relative and absolute tolerance", () => {
    expect(withinTolerance(9.9, 10, { rel: 0.01 })).toBe(true);
    expect(withinTolerance(9.8, 10, { rel: 0.01 })).toBe(false);
    expect(withinTolerance(0.004, 0, { abs: 0.005 })).toBe(true);
  });

  it("counts significant figures and rounds half away from zero", () => {
    expect(significantFigures("0.00450")).toBe(3);
    // Trailing zeros without a decimal point are ambiguous; the helper counts them.
    expect(significantFigures("1200")).toBe(4);
    expect(significantFigures("1.20e3")).toBe(3);
    expect(roundHalfAwayFromZero(2.5)).toBe(3);
    expect(roundHalfAwayFromZero(-2.5)).toBe(-3);
  });
});
