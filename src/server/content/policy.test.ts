import { describe, expect, it } from "vitest";
import {
  attributionFor,
  CONTENT_TIERS,
  CONTENT_USES,
  gate,
  ineffectiveGrants,
  permits,
  requiredUses,
  tierAllows,
  type ContentTier,
  type ContentUse,
  type SourceRights,
} from "./policy";

// The same table is implemented in SQL (public.tier_allows); keep them in step.
const CEILING: Record<ContentTier, ContentUse[]> = {
  open: [...CONTENT_USES],
  licensed: [...CONTENT_USES],
  internal: [...CONTENT_USES],
  official_public: CONTENT_USES.filter((u) => u !== "ai_training"),
  restricted: ["store", "model_evaluation"],
  synthetic: CONTENT_USES.filter((u) => u !== "ai_training" && u !== "external_share"),
};

const allUses = (code: string, tier: ContentTier): SourceRights => ({
  code,
  tier,
  licences: [
    { status: "active", permittedUses: [...CONTENT_USES], startsOn: null, expiresOn: null },
  ],
});

describe("tier ceilings", () => {
  for (const tier of CONTENT_TIERS) {
    for (const use of CONTENT_USES) {
      it(`${tier} ${CEILING[tier].includes(use) ? "allows" : "never allows"} ${use}`, () => {
        expect(tierAllows(tier, use)).toBe(CEILING[tier].includes(use));
        expect(permits(allUses("x", tier), use)).toBe(CEILING[tier].includes(use));
      });
    }
  }
});

describe("licences", () => {
  const s: SourceRights = {
    code: "partner",
    tier: "licensed",
    licences: [
      {
        status: "active",
        permittedUses: ["store", "display"],
        startsOn: "2027-01-01",
        expiresOn: "2027-12-31",
        attribution: "Courtesy of Partner",
      },
      { status: "withdrawn", permittedUses: ["ai_training"], startsOn: null, expiresOn: null },
    ],
  };
  it("permits only listed uses within the licence dates", () => {
    expect(permits(s, "display", "2027-06-01")).toBe(true);
    expect(permits(s, "display", "2026-12-31")).toBe(false);
    expect(permits(s, "display", "2028-01-01")).toBe(false);
    expect(permits(s, "derive_questions", "2027-06-01")).toBe(false);
  });
  it("ignores withdrawn licences", () => {
    expect(permits(s, "ai_training", "2027-06-01")).toBe(false);
  });
  it("needs a licence for everything except synthetic material", () => {
    expect(permits({ code: "x", tier: "open", licences: [] }, "store")).toBe(false);
    expect(permits({ code: "x", tier: "internal", licences: [] }, "store")).toBe(false);
    expect(permits({ code: "x", tier: "synthetic", licences: [] }, "store")).toBe(true);
  });
  it("returns the attribution the licence requires", () => {
    expect(attributionFor(s, "display", "2027-06-01")).toBe("Courtesy of Partner");
  });
  it("reports grants the tier drops", () => {
    expect(ineffectiveGrants(allUses("r", "restricted"))).toEqual([
      "display",
      "derive_questions",
      "ai_retrieval",
      "ai_training",
      "external_share",
      "third_party_ai_processing",
    ]);
  });
});

describe("AI uses are kept apart", () => {
  it("needs third-party AI processing for hosted retrieval, evaluation and training", () => {
    expect(requiredUses("ai_retrieval")).toEqual(["ai_retrieval", "third_party_ai_processing"]);
    expect(requiredUses("model_evaluation")).toEqual([
      "model_evaluation",
      "third_party_ai_processing",
    ]);
    expect(requiredUses("ai_training")).toEqual(["ai_training", "third_party_ai_processing"]);
    expect(requiredUses("ai_retrieval", { selfHostedModel: true })).toEqual(["ai_retrieval"]);
    expect(requiredUses("display")).toEqual(["display"]);
    expect(requiredUses("store")).toEqual(["store"]);
  });
  it("does not treat redistribution and AI inference as the same use", () => {
    const shareOnly: SourceRights = {
      code: "s",
      tier: "licensed",
      licences: [
        {
          status: "active",
          permittedUses: ["store", "ai_retrieval", "external_share"],
          startsOn: null,
          expiresOn: null,
        },
      ],
    };
    expect(permits(shareOnly, "third_party_ai_processing")).toBe(false);
  });
  it("lets restricted material reach only a self-hosted evaluation model", () => {
    const r = allUses("r", "restricted");
    expect(requiredUses("model_evaluation").every((u) => permits(r, u))).toBe(false);
    expect(
      requiredUses("model_evaluation", { selfHostedModel: true }).every((u) => permits(r, u)),
    ).toBe(true);
  });
});

describe("gate", () => {
  it("splits items and explains every refusal", () => {
    const sources = new Map<string, SourceRights>([
      ["open", allUses("open", "open")],
      ["restricted", allUses("restricted", "restricted")],
    ]);
    const g = gate(["open", "restricted", "unknown"], "ai_training", (k) => sources.get(k));
    expect(g.allowed).toEqual(["open"]);
    expect(g.refused.map((r) => r.reason)).toEqual([
      "restricted: tier restricted never allows ai_training",
      "source is not in the registry",
    ]);
  });
});
