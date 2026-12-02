import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { permittedUses } from "./policy";
import {
  checkRegistry,
  parseRegistry,
  publishersFileSchema,
  toSourceRights,
  validIsbn,
  type LicenceEntry,
  type Registry,
  type SourceEntry,
} from "./registry";
import { sourceWith } from "./testing/fixtures";

const licence = (o: Partial<LicenceEntry>): LicenceEntry => ({
  code: "l1",
  basis: "open_licence",
  status: "active",
  licence_name: "CC BY 4.0",
  licence_url: "https://creativecommons.org/licenses/by/4.0/",
  licensor: "Press",
  permitted_uses: ["store"],
  conditions: [],
  territory: "worldwide",
  decided_by: "rights manager",
  decided_on: "2026-12-02",
  ...o,
});
const reg = (...sources: SourceEntry[]): Registry => ({ registry_version: 1, sources });
const errors = (r: Registry) =>
  checkRegistry(r)
    .filter((i) => i.severity === "error")
    .map((i) => i.message);

describe("ISBN", () => {
  it("checks ISBN-13 and ISBN-10 check digits", () => {
    expect(validIsbn("978-0-306-40615-7")).toBe(true);
    expect(validIsbn("978-0-306-40615-6")).toBe(false);
    expect(validIsbn("0-306-40615-2")).toBe(true);
    expect(validIsbn("0306406153")).toBe(false);
  });
});

describe("registry checks", () => {
  it("puts non-commercial licences in the restricted tier", () => {
    const s = sourceWith({
      code: "nc",
      tier: "open",
      licences: [licence({ licence_name: "CC BY-NC-SA 4.0" })],
    });
    expect(errors(reg(s))).toContain(
      "l1: a non-commercial licence puts the source in the restricted tier",
    );
  });
  it("rejects deriving questions under a no-derivatives licence", () => {
    const s = sourceWith({
      code: "nd",
      tier: "open",
      licences: [licence({ licence_name: "CC BY-ND 4.0", permitted_uses: ["derive_questions"] })],
    });
    expect(errors(reg(s))).toContain(
      "l1: a no-derivatives licence cannot permit deriving questions",
    );
  });
  it("never infers AI training from an open licence", () => {
    const s = sourceWith({
      code: "by",
      tier: "open",
      licences: [licence({ permitted_uses: ["ai_training"] })],
    });
    expect(errors(reg(s))).toContain(
      "l1: AI training under an open licence needs a recorded rights decision in notes",
    );
  });
  it("requires evidence for agreements and a decision for active licences", () => {
    const s = sourceWith({
      code: "pub",
      tier: "licensed",
      licences: [licence({ basis: "publisher_agreement", licence_url: null, decided_on: null })],
    });
    expect(errors(reg(s))).toEqual(
      expect.arrayContaining([
        "l1: an active licence needs decided_on",
        "l1: an agreement needs its evidence path and SHA-256",
      ]),
    );
  });
  it("rejects unknown open licences and duplicate codes", () => {
    const a = sourceWith({
      code: "a",
      tier: "open",
      licences: [licence({ licence_name: "Free!" })],
    });
    expect(errors(reg(a, a))).toEqual(
      expect.arrayContaining([
        "duplicate source code",
        expect.stringContaining("unknown open licence"),
      ]),
    );
  });
  it("warns when a licence lists uses the tier drops", () => {
    const s = sourceWith({
      code: "r",
      tier: "restricted",
      licences: [
        licence({
          basis: "publisher_agreement",
          licence_name: "x",
          licence_url: null,
          evidence_path: "a.pdf",
          evidence_sha256: "d".repeat(64),
          permitted_uses: ["store", "display"],
        }),
      ],
    });
    expect(checkRegistry(reg(s))).toContainEqual({
      source: "r",
      severity: "warning",
      message: "licences list display, which the restricted tier never allows",
    });
  });
});

describe("the committed registry", () => {
  const registry = parseRegistry(parse(readFileSync("content/registry/sources.yaml", "utf8")));

  it("passes every check", () => {
    expect(errors(registry)).toEqual([]);
  });
  it("permits nothing for any third-party source today", () => {
    for (const s of registry.sources) {
      if (s.tier === "synthetic" || s.tier === "internal") continue;
      expect([s.code, permittedUses(toSourceRights(s))]).toEqual([s.code, []]);
    }
  });
  it("grants owner-authored content only what CA-5 covers (no training, no external sharing)", () => {
    const owner = registry.sources.find((s) => s.code === "eie-owner-authored");
    expect(owner && permittedUses(toSourceRights(owner), "2026-12-02")).toEqual([
      "store",
      "display",
      "derive_questions",
      "ai_retrieval",
      "model_evaluation",
    ]);
  });
  it("has a valid publishers file in which nobody is licensed", () => {
    const p = publishersFileSchema.parse(
      parse(readFileSync("content/registry/publishers.yaml", "utf8")),
    );
    expect(p.publishers.length).toBeGreaterThan(5);
    expect(p.publishers.every((x) => x.status === "not_licensed")).toBe(true);
  });
});
