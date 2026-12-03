/**
 * Content-use policy: what each piece of source material may be used for.
 *
 * This mirrors `public.tier_allows` and `public.source_permits` in
 * supabase/migrations/20261202200000_knowledge_sources.sql so offline tools
 * (extraction, exports, the registry check) apply the same rule as the
 * database. policy.test.ts holds the shared truth table; the pgTAP test
 * 07_knowledge_sources checks the database side.
 *
 * The rule: a use is permitted only when the source's tier allows it AND an
 * active, in-date licence for that source lists it. Synthetic test material
 * needs no licence. Nothing is permitted by default.
 */

export const CONTENT_TIERS = [
  "open",
  "official_public",
  "licensed",
  "restricted",
  "internal",
  "synthetic",
] as const;
export type ContentTier = (typeof CONTENT_TIERS)[number];

export const CONTENT_USES = [
  "store",
  "display",
  "derive_questions",
  "ai_retrieval",
  "ai_training",
  "model_evaluation",
  "external_share",
  "third_party_ai_processing",
] as const;
export type ContentUse = (typeof CONTENT_USES)[number];

/**
 * Uses that ownership or any other grant never implies. A licence lists them
 * only with a cited decision (`ai_decision_ref`); see AI_DATA_GOVERNANCE.md §3.
 */
export const AI_USES_NEEDING_DECISION: readonly ContentUse[] = [
  "ai_training",
  "third_party_ai_processing",
];

/** AI uses that, when run through a hosted model, also send content to its provider. */
const MODEL_USES: readonly ContentUse[] = ["ai_retrieval", "model_evaluation", "ai_training"];

/**
 * Every use a source must permit for `use` to happen. Retrieval, evaluation
 * and training through a model run by an external provider also need
 * `third_party_ai_processing`; only a model on EIE's own infrastructure
 * (`selfHostedModel`) avoids that. Mirrors `segments_for_use(via_external_ai)`.
 */
export function requiredUses(
  use: ContentUse,
  opts: { readonly selfHostedModel?: boolean } = {},
): ContentUse[] {
  return MODEL_USES.includes(use) && !opts.selfHostedModel
    ? [use, "third_party_ai_processing"]
    : [use];
}

export const LICENCE_STATUSES = ["draft", "active", "expired", "withdrawn", "refused"] as const;
export type LicenceStatus = (typeof LICENCE_STATUSES)[number];

/** The most any licence can grant for a source of this tier. */
export function tierAllows(tier: ContentTier, use: ContentUse): boolean {
  switch (tier) {
    case "open":
    case "licensed":
    case "internal":
      return true;
    case "official_public":
      return use !== "ai_training";
    case "restricted":
      return use === "store" || use === "model_evaluation";
    case "synthetic":
      return use !== "ai_training" && use !== "external_share";
  }
}

export type LicenceTerms = {
  readonly status: LicenceStatus;
  readonly permittedUses: readonly ContentUse[];
  /** ISO dates (YYYY-MM-DD); null means open-ended. */
  readonly startsOn: string | null;
  readonly expiresOn: string | null;
  readonly attribution?: string | null;
};

export type SourceRights = {
  readonly code: string;
  readonly tier: ContentTier;
  readonly licences: readonly LicenceTerms[];
};

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function inForce(l: LicenceTerms, onDate: string): boolean {
  return (
    l.status === "active" &&
    (l.startsOn === null || l.startsOn <= onDate) &&
    (l.expiresOn === null || l.expiresOn >= onDate)
  );
}

export function permits(source: SourceRights, use: ContentUse, onDate: string = today()): boolean {
  if (!tierAllows(source.tier, use)) return false;
  if (source.tier === "synthetic") return true;
  return source.licences.some((l) => inForce(l, onDate) && l.permittedUses.includes(use));
}

/** Every use the source permits today, in CONTENT_USES order. */
export function permittedUses(source: SourceRights, onDate: string = today()): ContentUse[] {
  return CONTENT_USES.filter((u) => permits(source, u, onDate));
}

/** The attribution text an in-force licence requires for this use, if any. */
export function attributionFor(
  source: SourceRights,
  use: ContentUse,
  onDate: string = today(),
): string | null {
  const l = source.licences.find(
    (x) => inForce(x, onDate) && x.permittedUses.includes(use) && x.attribution,
  );
  return l?.attribution ?? null;
}

/** Uses a licence lists that the tier silently drops: worth showing to a rights manager. */
export function ineffectiveGrants(source: SourceRights): ContentUse[] {
  const listed = new Set(source.licences.flatMap((l) => l.permittedUses));
  return CONTENT_USES.filter((u) => listed.has(u) && !tierAllows(source.tier, u));
}

export type Gated<T> = { readonly allowed: T[]; readonly refused: { item: T; reason: string }[] };

/**
 * Splits items into those whose source permits `use` and those it does not.
 * Every export (training sets, retrieval indexes, question drafts) goes
 * through here; nothing is passed on silently.
 */
export function gate<T>(
  items: readonly T[],
  use: ContentUse,
  sourceOf: (item: T) => SourceRights | undefined,
  onDate: string = today(),
): Gated<T> {
  const allowed: T[] = [];
  const refused: { item: T; reason: string }[] = [];
  for (const item of items) {
    const s = sourceOf(item);
    if (!s) refused.push({ item, reason: "source is not in the registry" });
    else if (!tierAllows(s.tier, use))
      refused.push({ item, reason: `${s.code}: tier ${s.tier} never allows ${use}` });
    else if (!permits(s, use, onDate))
      refused.push({ item, reason: `${s.code}: no active licence permits ${use}` });
    else allowed.push(item);
  }
  return { allowed, refused };
}
