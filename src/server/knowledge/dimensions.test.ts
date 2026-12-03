import { describe, expect, it } from "vitest";
import { dimensionOf, unitDimension } from "./dimensions";

const dims = {
  u: unitDimension("m/s"),
  g: unitDimension("m/s^2"),
  t: unitDimension("s"),
  theta: unitDimension("rad"),
  m: unitDimension("kg"),
  x: unitDimension("1"),
};
const dimOf = (e: string) => {
  const r = dimensionOf(e, dims);
  if (!r.ok) throw new Error(r.message);
  return r.dim;
};

describe("dimensionOf", () => {
  it("multiplies, divides and raises to constant powers", () => {
    expect(dimOf("u^2*sin(2*theta)/g")).toEqual(unitDimension("m"));
    expect(dimOf("m*u^2/2")).toEqual(unitDimension("J"));
    expect(dimOf("sqrt(u^2)")).toEqual(unitDimension("m/s"));
    expect(dimOf("u*t + g*t^2/2")).toEqual(unitDimension("m"));
    expect(dimOf("2*pi")).toEqual(unitDimension("1"));
  });

  it("refuses adding unlike dimensions", () => {
    expect(dimensionOf("u + g", dims).ok).toBe(false);
  });

  it("needs dimensionless arguments for transcendental functions", () => {
    expect(dimensionOf("sin(u)", dims).ok).toBe(false);
    expect(dimensionOf("exp(x)", dims).ok).toBe(true);
    expect(dimensionOf("ln(t)", dims).ok).toBe(false);
  });

  it("allows a variable exponent only on dimensionless quantities", () => {
    expect(dimensionOf("x^x", dims).ok).toBe(true);
    expect(dimensionOf("u^x", dims).ok).toBe(false);
  });

  it("reports unknown variables and parse errors", () => {
    expect(dimensionOf("v*t", dims)).toEqual({ ok: false, message: "no unit for v" });
    expect(dimensionOf("u*(t", dims).ok).toBe(false);
  });

  it("treats min, max and atan2 as needing like dimensions", () => {
    expect(dimOf("max(u, g*t)")).toEqual(unitDimension("m/s"));
    expect(dimensionOf("min(u, t)", dims).ok).toBe(false);
    expect(dimOf("atan2(u, g*t)")).toEqual(unitDimension("1"));
  });
});
