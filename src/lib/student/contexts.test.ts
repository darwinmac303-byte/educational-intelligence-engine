import { describe, expect, it } from "vitest";
import {
  buildContexts,
  contextSlug,
  currentContext,
  findContext,
  parseContextSlug,
  unitInContext,
} from "./contexts";

const e = (id: string, trackCode: string, isPrimary = false, trackName = trackCode) => ({
  id,
  trackCode,
  trackName,
  targetYear: null,
  isPrimary,
});

describe("study contexts", () => {
  it("builds one context per enrolment, CBSE with the profile class", () => {
    const ctx = buildContexts(
      [e("1", "JEE_MAIN", false, "JEE Main"), e("2", "CBSE", true, "CBSE")],
      "11",
    );
    expect(ctx.map((c) => c.slug)).toEqual(["jee-main", "cbse-11"]);
    expect(ctx[1]?.label).toBe("CBSE · Class 11");
    expect(currentContext(ctx)?.slug).toBe("cbse-11");
  });

  it("marks a CBSE context incomplete without a class 9–12 (a dropper has none)", () => {
    const [c] = buildContexts([e("1", "CBSE", true)], "dropper");
    expect(c?.complete).toBe(false);
    expect(c?.slug).toBe("cbse");
    expect(c?.classLevel).toBeNull();
  });

  it("falls back to the first enrolment when none is primary", () => {
    const ctx = buildContexts([e("a", "NEET_UG"), e("b", "JEE_MAIN")], null);
    expect(currentContext(ctx)?.enrollmentId).toBe("a");
    expect(ctx.filter((c) => c.isCurrent)).toHaveLength(1);
  });

  it("ignores unknown tracks and returns no current context when empty", () => {
    expect(buildContexts([e("x", "OLYMPIAD")], "12")).toEqual([]);
    expect(currentContext([])).toBeNull();
  });

  it("round-trips slugs and refuses anything else", () => {
    expect(parseContextSlug(contextSlug("JEE_ADV", null))).toEqual({
      trackCode: "JEE_ADV",
      classLevel: null,
    });
    expect(parseContextSlug("cbse-12")).toEqual({ trackCode: "CBSE", classLevel: "12" });
    expect(parseContextSlug("cbse-8")).toBeNull();
    expect(parseContextSlug("cbse-13")).toBeNull();
    expect(parseContextSlug("../admin")).toBeNull();
    expect(parseContextSlug("JEE_MAIN")).toBeNull();
  });

  it("keeps CBSE units to the context's class only", () => {
    const [cbse] = buildContexts([e("1", "CBSE", true)], "12");
    const [jee] = buildContexts([e("2", "JEE_MAIN", true)], "12");
    expect(unitInContext(cbse!, "12")).toBe(true);
    expect(unitInContext(cbse!, "11")).toBe(false);
    expect(unitInContext(jee!, null)).toBe(true);
    expect(findContext([cbse!, jee!], "jee-main")?.enrollmentId).toBe("2");
  });
});
