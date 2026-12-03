import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "./normalize";

describe("normalizeAnswer", () => {
  it("normalises choices", () => {
    expect(normalizeAnswer("mcq_single", { selected: ["b"] }, null)).toEqual({
      ok: true,
      normalized: { selected: ["B"] },
    });
    expect(normalizeAnswer("mcq_single", { selected: ["A", "B"] }, null).ok).toBe(false);
    expect(normalizeAnswer("mcq_multi", { selected: ["C", "a", "C"] }, null)).toEqual({
      ok: true,
      normalized: { selected: ["A", "C"] },
    });
    expect(normalizeAnswer("mcq_single", { selected: [] }, null)).toEqual({
      ok: true,
      normalized: null,
    });
  });

  it("converts numbers with units into the answer's unit", () => {
    const r = normalizeAnswer("numerical", { text: "72 km/h" }, "m/s");
    expect(r.ok && r.normalized && "value" in r.normalized ? r.normalized.value : NaN).toBeCloseTo(
      20,
    );
    const cm = normalizeAnswer("numerical", { text: "0.6 m" }, "cm");
    expect(
      cm.ok && cm.normalized && "value" in cm.normalized ? cm.normalized.value : NaN,
    ).toBeCloseTo(60);
    expect(normalizeAnswer("numerical", { text: "20 kg" }, "m/s").ok).toBe(false);
  });

  it("reads bare numbers and rejects junk", () => {
    expect(normalizeAnswer("integer", { text: "1,200" }, null)).toEqual({
      ok: true,
      normalized: { value: 1200 },
    });
    expect(normalizeAnswer("numerical", { text: "3/4" }, null)).toEqual({
      ok: true,
      normalized: { value: 0.75 },
    });
    expect(normalizeAnswer("integer", { text: "twelve" }, null).ok).toBe(false);
    expect(normalizeAnswer("integer", { text: "" }, null)).toEqual({ ok: true, normalized: null });
  });
});
