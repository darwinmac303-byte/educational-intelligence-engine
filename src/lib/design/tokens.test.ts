import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COLORS, CONTRAST_PAIRS, contrastRatio } from "./tokens";

describe("design tokens", () => {
  it.each(CONTRAST_PAIRS)("$fg on $bg meets $min:1", ({ fg, bg, min }) => {
    expect(contrastRatio(COLORS[fg], COLORS[bg])).toBeGreaterThanOrEqual(min);
  });

  it("globals.css declares exactly these colour tokens", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const declared = Object.fromEntries(
      [...css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [
        m[1],
        m[2]?.toLowerCase(),
      ]),
    );
    expect(declared).toEqual(COLORS);
  });

  it("computes known ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });
});
