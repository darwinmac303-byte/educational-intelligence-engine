/**
 * The shared Question Representation (QR) and SolutionGraph (ADR-030).
 *
 * One QR travels through the six engines; each adds its own part and a run
 * trace entry, and none overwrites another's:
 *
 *   EIE-01 understanding  → format, quantities, target
 *   EIE-02 placement      → placement, concepts (advisory until its gate)
 *   EIE-03 solving        → solution (a SolutionGraph)
 *   EIE-04 verification   → verdict (independent of the solver)
 *   EIE-05 explanation    → explanation (only from a verified graph)
 *   EIE-06 complexity     → complexity profile
 *
 * Contract rules (enforced by validateQR in ./invariants.ts):
 *   - an answer is shown as correct only with verdict "verified", which
 *     needs at least two passing checks by different methods, at least one
 *     of them establishing the value itself (VALUE_METHODS), no failing
 *     check, and a solutionHash matching the graph it judged. That the
 *     value check is independent of the solver (a separate evaluator, not
 *     a re-run) is EIE-04's duty, tested in P1-M4; this contract cannot see it;
 *   - an explanation may only be built from a graph with a verified verdict;
 *   - provenance never loosens: derived parts inherit the question's uses.
 */
import { z } from "zod";

/**
 * Content uses, as in the platform's rights policy (src/server/content/policy.ts).
 * Repeated here because the engine imports nothing from platform modules;
 * src/server/knowledge/check.test.ts pins the two lists together.
 */
export const QR_CONTENT_USES = [
  "store",
  "display",
  "derive_questions",
  "ai_retrieval",
  "ai_training",
  "model_evaluation",
  "external_share",
  "third_party_ai_processing",
] as const;

export const ENGINES = ["EIE-01", "EIE-02", "EIE-03", "EIE-04", "EIE-05", "EIE-06"] as const;
export type EngineId = (typeof ENGINES)[number];

export const QR_TRACKS = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;

export const QUESTION_FORMATS = [
  "mcq_single",
  "mcq_multi",
  "numerical",
  "integer",
  "expression",
  "assertion_reason",
  "match_columns",
  "subjective",
] as const;

const nodeId = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);

/** A number with its unit as read from the text (EIE-01). */
export const quantitySchema = z
  .object({
    /** Symbol bound to the quantity, if the text or EIE-01 gives one ("u", "theta"). */
    symbol: nodeId.optional(),
    value: z.number(),
    /**
     * Unit text as the engine's unit parser reads it; "1" for a pure number.
     * EIE-01 also writes "degC" (absolute Celsius) and "%", which the unit
     * parser does not take: read them with toSI() from understand.ts.
     */
    unit: z.string().min(1),
    /** Value in SI base units (after the unit's scale). */
    si: z.number(),
    /** What the quantity is, when EIE-01 can tell ("initial speed"). */
    role: z.string().max(80).optional(),
    /** Character span in the stem, for highlighting and audit. */
    span: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
  })
  .strict();

export const targetSchema = z
  .object({
    kind: z.enum(["numeric", "expression", "choice", "fact", "proof", "unknown"]),
    /** What is asked for ("horizontal range"). */
    description: z.string().max(200),
    symbol: nodeId.optional(),
    unit: z.string().optional(),
  })
  .strict();

export const conceptRefSchema = z
  .object({
    id: z.string(),
    role: z.enum(["tests", "uses", "distractor_targets"]),
    score: z.number().nonnegative(),
  })
  .strict();

export const placementSchema = z
  .object({
    track: z.enum(QR_TRACKS),
    status: z.enum(["classified", "ambiguous", "abstained"]),
    subject: z.string().nullable(),
    chapter: z.string().nullable(),
    topic: z.string().nullable(),
    reason: z.string().optional(),
    /** True while EIE-02 has not met its release gate: a suggestion, never a placement. */
    advisory: z.boolean(),
  })
  .strict();

// --------------------------------------------------------------- SolutionGraph
export const SOLUTION_NODE_KINDS = [
  "given", // a quantity read from the question
  "constant", // a Knowledge Layer constant
  "lookup", // a Knowledge Layer datum (atomic weight, fact card)
  "formula", // a Knowledge Layer formula applied to inputs
  "compute", // an expression over inputs, not a library formula
  "answer", // the value that answers the target
] as const;

export const solutionNodeSchema = z
  .object({
    id: nodeId,
    kind: z.enum(SOLUTION_NODE_KINDS),
    /** Knowledge Layer entry id (formula, constant, element, fact card) when used. */
    ref: z.string().optional(),
    /** Expression over input node ids (formula / compute / answer). */
    expr: z.string().optional(),
    /**
     * Instead of expr, for a formula solved for one of its other variables:
     * an expression over the inputs and this node's own id whose root (= 0)
     * is the node's value. EIE-04 checks it by back-substitution.
     */
    equation: z.string().optional(),
    inputs: z.array(nodeId).default([]),
    value: z.number().optional(),
    unit: z.string().optional(),
    /** Validity conditions assumed by this step (from the formula, or stated). */
    assumes: z.array(z.string()).default([]),
    /** One line saying what the step does, for EIE-05. */
    note: z.string().max(300).optional(),
  })
  .strict();

export const solutionGraphSchema = z
  .object({
    nodes: z.array(solutionNodeSchema).min(1),
    answer: nodeId,
    /** Which solver produced it and with which Knowledge Layer version. */
    producedBy: z
      .object({
        engine: z.literal("EIE-03"),
        version: z.string(),
        knowledgeVersion: z.string(),
      })
      .strict(),
  })
  .strict();

// ------------------------------------------------------------------- Verdict
export const CHECK_METHODS = [
  "recompute_independent", // re-evaluate the graph with a separate evaluator
  "alternative_route", // a different formula path reaching the same value
  "dimensional_analysis",
  "limiting_case",
  "symbolic_equivalence",
  "back_substitution",
  "key_comparison", // agreement with a human-authored key
  "option_consistency",
  "validity_conditions",
  "given_provenance", // each given value is stated in the question (EIE-04, P1-M4)
  "target_match", // the answer node is the quantity the question asks for (EIE-04, P1-M4)
] as const;

/**
 * Checks that establish the answer's value. Dimensions, validity conditions
 * and option consistency are necessary but never sufficient on their own.
 */
export const VALUE_METHODS: ReadonlySet<(typeof CHECK_METHODS)[number]> = new Set([
  "recompute_independent",
  "alternative_route",
  "back_substitution",
  "symbolic_equivalence",
  "key_comparison",
]);

export const checkSchema = z
  .object({
    method: z.enum(CHECK_METHODS),
    outcome: z.enum(["pass", "fail", "inconclusive"]),
    detail: z.string().max(500).optional(),
  })
  .strict();

export const verdictSchema = z
  .object({
    status: z.enum(["verified", "refuted", "unverified"]),
    checks: z.array(checkSchema),
    by: z.literal("EIE-04"),
    version: z.string(),
    /** solutionHash() of the graph this verdict judged; a changed graph voids it. */
    solutionHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .strict();

// ------------------------------------------------------- explanation, complexity
export const explanationSchema = z
  .object({
    /** Each line cites the solution node(s) it explains: faithfulness is checkable. */
    steps: z.array(z.object({ text: z.string().min(1), nodes: z.array(nodeId).min(1) }).strict()),
    misconceptions: z.array(z.string()).default([]),
    /** False until EIE-05 meets its gate; then still only with human review. */
    authoritative: z.boolean(),
  })
  .strict();

export const complexitySchema = z
  .object({
    steps: z.number().int().min(0),
    distinctConcepts: z.number().int().min(0),
    formulaCount: z.number().int().min(0),
    algebraicDepth: z.number().int().min(0),
    unitConversions: z.number().int().min(0),
    /** Provisional composite; not a difficulty label until EIE-06 meets its gate. */
    score: z.number().min(0),
  })
  .strict();

// ----------------------------------------------------------------- provenance
export const qrProvenanceSchema = z
  .object({
    /** Registry source code of the question. */
    source: z.string(),
    tier: z.enum(["open", "official_public", "licensed", "restricted", "internal", "synthetic"]),
    /** Effective uses (source licence ∩ entry); everything derived inherits the strictest. */
    permittedUses: z.array(z.enum(QR_CONTENT_USES)),
    aiGenerated: z.boolean(),
  })
  .strict();

export const traceEntrySchema = z
  .object({
    engine: z.enum(ENGINES),
    version: z.string(),
    outcome: z.enum(["ok", "abstained", "failed"]),
    note: z.string().max(300).optional(),
    /** Knowledge Layer entries the engine read, for provenance inheritance. */
    used: z.array(z.string()).default([]),
  })
  .strict();

export const qrSchema = z
  .object({
    qrVersion: z.literal(1),
    /** SHA-256 of the normalised stem and options. */
    id: z.string().regex(/^[0-9a-f]{64}$/),
    text: z
      .object({
        stem: z.string().min(1).max(10000),
        options: z.record(z.string(), z.string()).optional(),
      })
      .strict(),
    track: z.enum(QR_TRACKS).nullable(),
    format: z
      .object({
        type: z.enum(QUESTION_FORMATS),
        confidence: z.enum(["certain", "likely", "unsure"]),
      })
      .strict()
      .optional(),
    quantities: z.array(quantitySchema).default([]),
    target: targetSchema.optional(),
    placement: placementSchema.optional(),
    concepts: z.array(conceptRefSchema).default([]),
    solution: solutionGraphSchema.optional(),
    verdict: verdictSchema.optional(),
    explanation: explanationSchema.optional(),
    complexity: complexitySchema.optional(),
    provenance: qrProvenanceSchema,
    trace: z.array(traceEntrySchema).default([]),
  })
  .strict();

export type Quantity = z.infer<typeof quantitySchema>;
export type Target = z.infer<typeof targetSchema>;
export type Placement = z.infer<typeof placementSchema>;
export type SolutionNode = z.infer<typeof solutionNodeSchema>;
export type SolutionGraph = z.infer<typeof solutionGraphSchema>;
export type Check = z.infer<typeof checkSchema>;
export type Verdict = z.infer<typeof verdictSchema>;
export type Explanation = z.infer<typeof explanationSchema>;
export type Complexity = z.infer<typeof complexitySchema>;
export type QRProvenance = z.infer<typeof qrProvenanceSchema>;
export type TraceEntry = z.infer<typeof traceEntrySchema>;
export type QuestionRepresentation = z.infer<typeof qrSchema>;
