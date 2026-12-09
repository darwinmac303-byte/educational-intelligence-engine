import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COLORS, CONTRAST_PAIRS, DARK_COLORS, contrastRatio } from "./tokens";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

function declaredIn(selectorStart: string): Record<string, string | undefined> {
  const start = css.indexOf(selectorStart);
  if (start < 0) throw new Error(`globals.css has no block starting ${selectorStart}`);
  const end = css.indexOf("}", start);
  const body = css.slice(start, end);
  return Object.fromEntries(
    [...body.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [
      m[1],
      m[2]?.toLowerCase(),
    ]),
  );
}

const DARK_WITHOUT_NAV = Object.fromEntries(
  Object.entries(DARK_COLORS).filter(([k]) => !k.startsWith("nav-")),
);

describe("design tokens", () => {
  it.each(CONTRAST_PAIRS)("light: $fg on $bg meets $min:1", ({ fg, bg, min }) => {
    expect(contrastRatio(COLORS[fg], COLORS[bg])).toBeGreaterThanOrEqual(min);
  });

  it.each(CONTRAST_PAIRS)("dark: $fg on $bg meets $min:1", ({ fg, bg, min }) => {
    expect(contrastRatio(DARK_COLORS[fg], DARK_COLORS[bg])).toBeGreaterThanOrEqual(min);
  });

  it("the @theme block declares exactly the light tokens", () => {
    expect(declaredIn("@theme {")).toEqual(COLORS);
  });

  it("the dark block declares the dark tokens (navigation colours unchanged)", () => {
    expect(declaredIn('[data-theme="dark"] {')).toEqual(DARK_WITHOUT_NAV);
  });

  it("the system-preference block matches the dark block", () => {
    expect(declaredIn('[data-theme="system"] {')).toEqual(DARK_WITHOUT_NAV);
  });

  it("computes known ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });
});
