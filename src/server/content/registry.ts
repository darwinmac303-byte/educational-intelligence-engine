import { z } from "zod";
import {
  AI_USES_NEEDING_DECISION,
  CONTENT_TIERS,
  CONTENT_USES,
  ineffectiveGrants,
  LICENCE_STATUSES,
  type ContentUse,
  type SourceRights,
} from "./policy.ts";

/**
 * The source registry: every work EIE holds, plans to hold, or has decided
 * not to use, with its bibliographic data and the licences that govern it.
 * The canonical copy is content/registry/sources.yaml (reviewed in pull
 * requests); the database mirrors it in public.sources and public.licences.
 *
 * Signed agreements themselves never enter this repository: a licence cites
 * the agreement by its path in the private store and its SHA-256.
 */

const code = z.string().regex(/^[a-z0-9][a-z0-9_.-]{1,63}$/);
const isoDate = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.date().transform((d) => d.toISOString().slice(0, 10)),
]);
const httpsUrl = z.string().regex(/^https:\/\/\S+$/, "must be an https URL");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const SOURCE_KINDS = [
  "official_syllabus",
  "official_bulletin",
  "official_paper",
  "textbook",
  "publisher",
  "owner",
  "model",
] as const;
export const MATERIAL_TYPES = [
  "textbook",
  "module",
  "question_bank",
  "solutions",
  "notes",
  "previous_paper",
  "sample_paper",
  "marking_scheme",
  "syllabus",
  "bulletin",
  "other",
] as const;
export const LICENCE_BASES = [
  "open_licence",
  "official_terms",
  "publisher_agreement",
  "contributor_agreement",
  "owner_authored",
  "public_domain",
  "synthetic",
] as const;
export const TRACK_CODES = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;

/** ISBN-10 or ISBN-13 with a valid check digit (hyphens and spaces allowed). */
export function validIsbn(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(s)) {
    const sum = [...s].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 === 0 ? 1 : 3), 0);
    return sum % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((acc, ch, i) => acc + (ch === "X" ? 10 : Number(ch)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
}

export const licenceSchema = z
  .object({
    code,
    basis: z.enum(LICENCE_BASES),
    status: z.enum(LICENCE_STATUSES),
    licence_name: z.string().min(1).max(200),
    licence_url: httpsUrl.nullish(),
    licensor: z.string().min(1).max(200),
    permitted_uses: z.array(z.enum(CONTENT_USES)).default([]),
    conditions: z.array(z.string().min(1)).default([]),
    attribution: z.string().max(1000).nullish(),
    territory: z.string().default("worldwide"),
    starts_on: isoDate.nullish(),
    expires_on: isoDate.nullish(),
    evidence_path: z.string().min(1).nullish(),
    evidence_sha256: sha256.nullish(),
    decided_by: z.string().min(1).nullish(),
    decided_on: isoDate.nullish(),
    /** Cites the decision that allowed ai_training or third_party_ai_processing. */
    ai_decision_ref: z.string().min(1).max(300).nullish(),
    notes: z.string().nullish(),
  })
  .strict();
export type LicenceEntry = z.infer<typeof licenceSchema>;

/**
 * A per-use reading of a source's terms, recorded so each use is classified
 * on its own rather than the whole work being called "prohibited". It is
 * advisory: it never grants anything (only an active licence does), and a
 * status awaiting legal review is not a conclusion. Uses outside the
 * system's own uses are included: linking/bibliographic references and short
 * quotations, which reproduce little or nothing.
 */
export const ASSESSED_USES = ["link_reference", "short_quotation", ...CONTENT_USES] as const;
export type AssessedUse = (typeof ASSESSED_USES)[number];
export const ASSESSMENT_STATUSES = [
  "allowed_without_licence",
  "unclear_pending_legal_review",
  "needs_permission",
  "prohibited_without_permission",
] as const;

const assessmentSchema = z
  .object({
    status: z.enum(ASSESSMENT_STATUSES),
    basis: z.string().min(1),
    legal_review: z.boolean(),
  })
  .strict()
  .refine((a) => a.status !== "unclear_pending_legal_review" || a.legal_review, {
    message: "an unclear use must be marked for legal review",
  });

export const useAssessmentSchema = z
  .object({
    checked_on: isoDate,
    uses: z.partialRecord(z.enum(ASSESSED_USES), assessmentSchema),
  })
  .strict();

export const sourceSchema = z
  .object({
    code,
    kind: z.enum(SOURCE_KINDS),
    material: z.enum(MATERIAL_TYPES),
    tier: z.enum(CONTENT_TIERS),
    title: z.string().min(1).max(300),
    publisher: z.string().min(1).max(200),
    authors: z.array(z.string().min(1)).default([]),
    edition: z.string().min(1).max(60).nullish(),
    publication_year: z.number().int().min(1900).max(2100).nullish(),
    isbn: z.string().nullish(),
    language: z
      .string()
      .regex(/^[a-z]{2}$/)
      .default("en"),
    url: httpsUrl.nullish(),
    subjects: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/)).default([]),
    tracks: z.array(z.enum(TRACK_CODES)).default([]),
    class_levels: z.array(z.number().int().min(1).max(12)).default([]),
    /** Optional table of contents, used to anchor chapter detection. */
    chapters: z
      .array(z.object({ number: z.string().min(1), title: z.string().min(1) }).strict())
      .default([]),
    /** False until someone has checked title, edition, year and ISBN against the work itself. */
    metadata_verified: z.boolean(),
    licences: z.array(licenceSchema).default([]),
    use_assessment: useAssessmentSchema.nullish(),
    notes: z.string().nullish(),
  })
  .strict();
export type SourceEntry = z.infer<typeof sourceSchema>;

export const registrySchema = z
  .object({
    registry_version: z.number().int().min(1),
    sources: z.array(sourceSchema),
  })
  .strict();
export type Registry = z.infer<typeof registrySchema>;

/**
 * What a known public licence allows a commercial product to do, at most.
 * AI training is never inferred from an open licence: it needs an explicit
 * rights decision recorded in the licence's notes (and, where the terms are
 * unclear, a lawyer's confirmation; docs/CONTENT_PIPELINE.md §0).
 */
const OPEN_LICENCE_CEILING: Record<string, { commercial: boolean; derivatives: boolean }> = {
  "CC0 1.0": { commercial: true, derivatives: true },
  "CC BY 4.0": { commercial: true, derivatives: true },
  "CC BY-SA 4.0": { commercial: true, derivatives: true },
  "CC BY-ND 4.0": { commercial: true, derivatives: false },
  "CC BY-NC 4.0": { commercial: false, derivatives: true },
  "CC BY-NC-SA 4.0": { commercial: false, derivatives: true },
  "CC BY-NC-ND 4.0": { commercial: false, derivatives: false },
  // Also forbids AI/ML training and use by tutoring businesses.
  "CK-12 Curriculum Materials License": { commercial: false, derivatives: true },
};

export type RegistryIssue = {
  readonly source: string;
  readonly severity: "error" | "warning";
  readonly message: string;
};

const OFFICIAL_KINDS = new Set(["official_syllabus", "official_bulletin", "official_paper"]);

/** Checks that go beyond the schema: consistency between tier, kind and licences. */
export function checkRegistry(registry: Registry): RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const codes = new Set<string>();
  const licenceCodes = new Set<string>();
  for (const s of registry.sources) {
    const add = (severity: RegistryIssue["severity"], message: string) =>
      issues.push({ source: s.code, severity, message });
    if (codes.has(s.code)) add("error", "duplicate source code");
    codes.add(s.code);
    if (s.isbn && !validIsbn(s.isbn)) add("error", `ISBN ${s.isbn} has an invalid check digit`);
    if (OFFICIAL_KINDS.has(s.kind) && !s.url) add("error", "an official document needs its URL");
    if (s.tier === "synthetic" && s.licences.some((l) => l.basis !== "synthetic"))
      add("error", "a synthetic source can only carry a synthetic licence");
    if (s.tier !== "synthetic" && s.licences.some((l) => l.basis === "synthetic"))
      add("error", "only synthetic sources carry a synthetic licence");
    if (s.tier === "open" && !s.licences.some((l) => l.basis === "open_licence"))
      add("error", "the open tier needs an open licence on record");
    if (s.tier === "licensed" && s.licences.some((l) => l.basis === "open_licence"))
      add("warning", "a licensed source carries an open licence; check the tier");

    for (const l of s.licences) {
      const addL = (severity: RegistryIssue["severity"], message: string) =>
        add(severity, `${l.code}: ${message}`);
      if (licenceCodes.has(l.code)) addL("error", "duplicate licence code");
      licenceCodes.add(l.code);
      if (l.status === "active" && !l.decided_on)
        addL("error", "an active licence needs decided_on");
      if (l.status === "active" && !l.decided_by)
        addL("error", "an active licence needs decided_by");
      if (l.status === "refused" && l.permitted_uses.length > 0)
        addL("error", "a refused licence grants nothing");
      if (
        (l.basis === "publisher_agreement" || l.basis === "contributor_agreement") &&
        (!l.evidence_path || !l.evidence_sha256)
      )
        addL("error", "an agreement needs its evidence path and SHA-256");
      if ((l.basis === "open_licence" || l.basis === "official_terms") && !l.licence_url)
        addL("error", "an open licence or official terms need the URL of the terms");
      if (l.starts_on && l.expires_on && l.expires_on < l.starts_on)
        addL("error", "expires before it starts");
      if (l.basis === "open_licence") {
        const ceiling = OPEN_LICENCE_CEILING[l.licence_name];
        if (!ceiling) {
          addL(
            "error",
            `unknown open licence "${l.licence_name}"; add it to the known list with its terms`,
          );
        } else {
          if (!ceiling.commercial && s.tier !== "restricted")
            addL("error", "a non-commercial licence puts the source in the restricted tier");
          if (!ceiling.derivatives && l.permitted_uses.includes("derive_questions"))
            addL("error", "a no-derivatives licence cannot permit deriving questions");
        }
      }
      // Ownership, an open licence or any other grant never implies these.
      for (const u of AI_USES_NEEDING_DECISION)
        if (l.permitted_uses.includes(u) && !l.ai_decision_ref)
          addL(
            "error",
            `${u} is never implied; cite the decision that allowed it in ai_decision_ref`,
          );
    }
    // An open licence cannot grant what the assessment says needs separate
    // permission: that permission is recorded as its own agreement.
    for (const [use, a] of Object.entries(s.use_assessment?.uses ?? {})) {
      if (a.status !== "needs_permission" && a.status !== "prohibited_without_permission") continue;
      for (const l of s.licences)
        if (
          l.status === "active" &&
          l.basis === "open_licence" &&
          (l.permitted_uses as string[]).includes(use)
        )
          add(
            "error",
            `${l.code}: grants ${use}, which the assessment says needs separate permission`,
          );
    }
    for (const u of ineffectiveGrants(toSourceRights(s)))
      add("warning", `licences list ${u}, which the ${s.tier} tier never allows`);
  }
  return issues;
}

export function toSourceRights(s: SourceEntry): SourceRights {
  return {
    code: s.code,
    tier: s.tier,
    licences: s.licences.map((l) => ({
      status: l.status,
      permittedUses: l.permitted_uses as ContentUse[],
      startsOn: l.starts_on ?? null,
      expiresOn: l.expires_on ?? null,
      attribution: l.attribution ?? null,
    })),
  };
}

export function parseRegistry(raw: unknown): Registry {
  return registrySchema.parse(raw);
}

export function sourceIndex(registry: Registry): Map<string, SourceEntry> {
  return new Map(registry.sources.map((s) => [s.code, s]));
}

/** Publishers we may want to license from: status only, never content. */
export const publishersFileSchema = z
  .object({
    registry_version: z.number().int().min(1),
    checked_on: isoDate,
    publishers: z.array(
      z
        .object({
          name: z.string().min(1),
          known_for: z.string().min(1),
          status: z.enum(["not_licensed", "in_discussion", "licensed", "declined"]),
          public_terms: z.string().min(1),
          permission_route: z.string().min(1),
          route_verified: z.boolean(),
          ai_terms: z.string().min(1),
          notes: z.string().nullish(),
        })
        .strict()
        .refine((p) => !p.route_verified || /https:\/\//.test(p.permission_route), {
          message: "a verified permission route must cite an https URL",
        }),
    ),
  })
  .strict();
export type PublishersFile = z.infer<typeof publishersFileSchema>;
