/**
 * Knowledge Layer schemas (Phase 1, ADR-030; docs/PHASE1_APPROVAL.md §3).
 *
 * The canonical copy of every store is a reviewed YAML file under
 * `knowledge/`; the database mirrors it (supabase/seed/knowledge.sql, built
 * by scripts/build-knowledge-seed.ts). Every entry carries the same
 * envelope: provenance, version, validation status and usage permissions.
 *
 * Track separation: entries are track-neutral facts. Whether a track teaches
 * an entry is an explicit per-track map (`taughtIn`), checked against that
 * track's syllabus, never implied. Track-specific data (marking schemes,
 * patterns, difficulty calibration) does not live in these stores.
 */
import { z } from "zod";
import { CONTENT_USES } from "../content/policy.ts";

export const TRACKS = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;
export type Track = (typeof TRACKS)[number];
export const SUBJECTS = ["physics", "chemistry", "mathematics", "biology"] as const;

/** Fixed status words. Only humans move an entry past `agent_prechecked`. */
export const VALIDATION_STATUSES = [
  "draft",
  "agent_prechecked",
  "reviewed",
  "adjudicated",
  "approved",
  "retired",
] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];
/** Statuses that require two independent human reviews. */
export const HUMAN_REVIEWED: ReadonlySet<ValidationStatus> = new Set([
  "reviewed",
  "adjudicated",
  "approved",
]);

export const ORIGINS = ["eie_engineering", "owner_authored", "official_public_data"] as const;

const id = z.string().regex(/^[a-z][a-z0-9_.-]{1,95}$/, "lower-case id");
const sourceCode = z.string().regex(/^[a-z0-9][a-z0-9_.-]{1,63}$/);
const isoDate = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.date().transform((d) => d.toISOString().slice(0, 10)),
]);

/** A reviewer is a person, identified by a role id the owner assigns. */
const reviewerId = z
  .string()
  .regex(/^reviewer:[a-z0-9_-]{2,40}$|^owner$/, "reviewers are people: reviewer:<id> or owner");

export const reviewSchema = z
  .object({
    reviewer: reviewerId,
    /** Entry version and entryContentHash() the reviewer saw; a later edit voids the review. */
    version: z.number().int().min(1),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    outcome: z.enum(["accept", "reject", "revise"]),
    date: isoDate,
    note: z.string().max(2000).optional(),
  })
  .strict();

export const provenanceSchema = z
  .object({
    origin: z.enum(ORIGINS),
    /** Who wrote the entry: `agent:<name>` for Claude-drafted, else a person. */
    author: z.string().regex(/^(agent|owner|reviewer):[a-z0-9_-]{2,40}$|^owner$/),
    /** Registry source code (content/registry/sources.yaml). */
    source: sourceCode,
    /** Published reference for a factual value (official public data). */
    citation: z.string().max(500).optional(),
    url: z
      .string()
      .regex(/^https:\/\/\S+$/)
      .optional(),
  })
  .strict();

export const envelopeShape = {
  id,
  version: z.number().int().min(1),
  status: z.enum(VALIDATION_STATUSES),
  provenance: provenanceSchema,
  /** Uses the entry is meant for; effective only where the source's active licence grants them. */
  permittedUses: z.array(z.enum(CONTENT_USES)).default([]),
  reviews: z.array(reviewSchema).default([]),
} as const;

const trackMap = z.partialRecord(z.enum(TRACKS), z.array(z.string().min(3)).min(1));

// ---------------------------------------------------------------- concepts
/** Sub-concepts refine a library concept (src/server/engine/concepts/library.ts). */
export const subConceptSchema = z
  .object({
    ...envelopeShape,
    parent: z.string(),
    name: z.string().min(2).max(120),
    terms: z.array(z.string().min(2)).default([]),
  })
  .strict();

export const conceptEdgeSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    /** from is needed before to; from explains (is the reason for) to. */
    kind: z.enum(["prerequisite", "explains"]),
    status: z.enum(VALIDATION_STATUSES),
    author: provenanceSchema.shape.author,
  })
  .strict();

// ---------------------------------------------------------------- formulas
export const formulaVariableSchema = z
  .object({
    symbol: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
    meaning: z.string().min(2).max(200),
    /** SI unit text the engine's unit parser reads ("m/s^2", "1" for none). */
    unit: z.string().min(1).max(40),
  })
  .strict();

export const formulaSchema = z
  .object({
    ...envelopeShape,
    name: z.string().min(3).max(160),
    subject: z.enum(SUBJECTS),
    concepts: z.array(z.string()).min(1),
    /** The quantity the formula defines, and its expression in the engine language. */
    defines: z.string(),
    expr: z.string().min(1).max(500),
    variables: z.array(formulaVariableSchema).min(1),
    /** Conditions under which the formula holds, in words; checked by EIE-03/04. */
    validity: z.array(z.string().min(3)).min(1),
    /** Physical or mathematical domain limits on variables, e.g. {"t": [0, null]}. */
    domains: z
      .record(z.string(), z.tuple([z.number().nullable(), z.number().nullable()]))
      .default({}),
    /** Explicit per-track teaching map: track → chapter codes of that track's syllabus. */
    taughtIn: trackMap,
    explanation: z.string().min(10).max(600),
  })
  .strict();

// ---------------------------------------------------------------- constants
export const constantSchema = z
  .object({
    ...envelopeShape,
    symbol: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
    name: z.string().min(3).max(160),
    value: z.number(),
    unit: z.string().min(1).max(40),
    /** exact (SI defining constant or conventional definition) or the standard uncertainty. */
    exact: z.boolean(),
    uncertainty: z.number().nonnegative().optional(),
  })
  .strict()
  .refine((c) => c.exact === (c.uncertainty === undefined), {
    message: "an exact constant has no uncertainty; a measured one must state it",
  });

// ---------------------------------------------------------------- chemical data
export const elementSchema = z
  .object({
    ...envelopeShape,
    symbol: z.string().regex(/^[A-Z][a-z]?$/),
    name: z.string().min(2).max(40),
    atomicNumber: z.number().int().min(1).max(118),
    /** Standard atomic weight (abridged), dimensionless (g/mol as molar mass). */
    atomicWeight: z.number().positive(),
  })
  .strict();

// ---------------------------------------------------------------- fact cards
export const factCardSchema = z
  .object({
    ...envelopeShape,
    subject: z.enum(SUBJECTS),
    concepts: z.array(z.string()).min(1),
    /** EIE's own wording; never copied from a textbook. */
    statement: z.string().min(10).max(800),
    taughtIn: trackMap,
  })
  .strict();

// ---------------------------------------------------------------- misconceptions
export const misconceptionSchema = z
  .object({
    ...envelopeShape,
    concept: z.string(),
    /** The wrong idea as a student might hold it. */
    belief: z.string().min(10).max(400),
    /** Why it is wrong, in EIE's words. */
    correction: z.string().min(10).max(800),
    /** Optional engine expression a student holding this belief would compute. */
    wrongExpr: z.string().max(500).optional(),
    formula: z.string().optional(),
  })
  .strict();

// ---------------------------------------------------------------- verified solution bank
export const solutionBankEntrySchema = z
  .object({
    ...envelopeShape,
    /** Question code the graph solves (question bank). */
    question: z.string(),
    /** SolutionGraph (src/server/engine/qr/types.ts), stored as data. */
    graph: z.unknown(),
    /** Verdict id from EIE-04; an entry without a verified verdict cannot be approved. */
    verdict: z.enum(["verified"]),
  })
  .strict();

export const STORES = {
  "sub-concepts": subConceptSchema,
  formulas: formulaSchema,
  constants: constantSchema,
  elements: elementSchema,
  "fact-cards": factCardSchema,
  misconceptions: misconceptionSchema,
  "solution-bank": solutionBankEntrySchema,
} as const;
export type StoreName = keyof typeof STORES;

export const storeFileSchema = <T extends z.ZodTypeAny>(entry: T) =>
  z
    .object({
      store: z.string(),
      store_version: z.number().int().min(1),
      entries: z.array(entry).default([]),
    })
    .strict();

/**
 * People the owner has appointed as reviewers (knowledge/reviewers.yaml).
 * Owner-controlled: an agent never edits it (guardrail in check-pr.mjs).
 */
export const reviewersFileSchema = z
  .object({
    store: z.literal("reviewers"),
    store_version: z.number().int().min(1),
    reviewers: z
      .array(z.string().regex(/^reviewer:[a-z0-9_-]{2,40}$/))
      .nullable()
      .transform((r) => r ?? []),
  })
  .strict();

export const conceptGraphFileSchema = z
  .object({
    store: z.literal("concept-graph"),
    store_version: z.number().int().min(1),
    edges: z.array(conceptEdgeSchema).default([]),
  })
  .strict();

export type SubConcept = z.infer<typeof subConceptSchema>;
export type ConceptEdge = z.infer<typeof conceptEdgeSchema>;
export type Formula = z.infer<typeof formulaSchema>;
export type Constant = z.infer<typeof constantSchema>;
export type Element = z.infer<typeof elementSchema>;
export type FactCard = z.infer<typeof factCardSchema>;
export type Misconception = z.infer<typeof misconceptionSchema>;
export type SolutionBankEntry = z.infer<typeof solutionBankEntrySchema>;
export type Envelope = {
  readonly id: string;
  readonly version: number;
  readonly status: ValidationStatus;
  readonly provenance: z.infer<typeof provenanceSchema>;
  readonly permittedUses: readonly (typeof CONTENT_USES)[number][];
  readonly reviews: readonly z.infer<typeof reviewSchema>[];
};
