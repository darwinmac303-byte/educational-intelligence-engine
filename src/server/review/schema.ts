/**
 * Human review infrastructure: the records a review store holds
 * (docs/reviewers/README.md, docs/reviewers/INFRASTRUCTURE.md).
 *
 * A review store is a directory the owner keeps outside this repository
 * (blind items and keys never enter git). Everything in it is validated
 * against these schemas. Only people the owner appoints review: reviewer
 * ids are pseudonymous (`reviewer:<slug>`). Ids containing obvious agent or
 * model words are refused, but that is a typing guard, not a control: the
 * control is that only the owner edits the registry and the store, which
 * live outside agents' reach (docs/reviewers/INFRASTRUCTURE.md §2).
 */
import { z } from "zod";

export const TRACKS = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;
export const SUBJECTS = ["physics", "chemistry", "mathematics", "biology"] as const;

/** What a set measures. Each kind has its own blind task and comparison. */
export const SET_KINDS = [
  "knowledge_entry", // Knowledge Layer entry review: no blind answer, checklist only
  "solve", // EIE-03/EIE-04: the reviewer solves the question blind
  "label", // EIE-01/EIE-02: the reviewer labels format, target, chapter, …
  "rate", // EIE-05: the reviewer rates an explanation
] as const;
export type SetKind = (typeof SET_KINDS)[number];

export const DECISIONS = ["accept", "revise", "reject"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Why an adjudicator ruled as they did. */
export const RULING_REASONS = [
  "reviewer_error",
  "key_wrong",
  "key_ambiguous",
  "wording_unclear",
  "insufficient_data",
  "out_of_syllabus",
  "copied_text",
  "recognised",
  "unresolved",
  "other",
] as const;

/** Checklist every reviewer completes after the blind part (CONTENT_PIPELINE.md §4.3). */
export const CHECKLIST = [
  "clear_wording",
  "one_defensible_answer",
  "sufficient_data",
  "key_correct",
  "solution_correct",
  "in_syllabus",
  "difficulty_right",
  "no_copied_text",
] as const;
/** Checklist for Knowledge Layer entries (docs/reviewers/README.md §3.1). */
export const ENTRY_CHECKLIST = [
  "content_correct",
  "units_and_conditions_correct",
  "track_mapping_correct",
  "own_words",
  "source_cited_correctly",
] as const;

const slug = /^[a-z0-9][a-z0-9-]{1,40}$/;
/** Words that would mean the "reviewer" is not a person. */
const NON_HUMAN = /(?:^|-)(?:agent|claude|bot|ai|llm|gpt|model|auto|engine|eie)(?:-|$)/;

export const reviewerIdSchema = z
  .string()
  .regex(/^reviewer:[a-z0-9][a-z0-9-]{1,40}$/, "reviewer ids look like reviewer:<slug>")
  .refine((id) => !NON_HUMAN.test(id.slice("reviewer:".length)), {
    message: "a reviewer id must not name an agent, a model or the engine",
  });
/** The owner reviews as "owner"; everyone else under a reviewer id. */
export const personIdSchema = z.union([z.literal("owner"), reviewerIdSchema]);

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/, "a SHA-256 hex digest");

export const reviewerSchema = z
  .object({
    id: reviewerIdSchema,
    roles: z.array(z.enum(["reviewer", "adjudicator"])).min(1),
    subjects: z.array(z.enum(SUBJECTS)).min(1),
    tracks: z.array(z.enum(TRACKS)).min(1),
    status: z.enum(["active", "paused", "removed"]),
    appointedBy: z.literal("owner"),
    appointedOn: date,
    /** Private-store path and SHA-256 of the signed agreement (the file never enters git). */
    agreement: z.object({ path: z.string().min(1), sha256 }).strict(),
    calibrated: z.boolean().default(false),
    /** Declared conflicts: item authors or other reviewers they must not be paired with. */
    conflicts: z.array(z.string()).default([]),
    /** Maximum open items at a time (workload cap). */
    maxOpenItems: z.number().int().positive().default(40),
  })
  .strict();
export type Reviewer = z.infer<typeof reviewerSchema>;

export const registrySchema = z
  .object({
    kind: z.literal("eie-reviewer-registry"),
    version: z.number().int().positive(),
    reviewers: z.array(reviewerSchema),
  })
  .strict()
  .superRefine((r, ctx) => {
    const seen = new Set<string>();
    for (const [i, rev] of r.reviewers.entries()) {
      if (seen.has(rev.id))
        ctx.addIssue({ code: "custom", path: ["reviewers", i, "id"], message: "duplicate id" });
      seen.add(rev.id);
    }
  });
export type Registry = z.infer<typeof registrySchema>;

/** One item of a set. Text, key and solution live only in the private store. */
export const itemSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,100}$/, "item ids are lower-case ids"),
    version: z.number().int().positive(),
    /**
     * The track the item is written for. Knowledge Layer entries are
     * track-neutral (their per-track mapping is part of what is reviewed), so
     * they have none, and any reviewer of the subject may review them.
     */
    track: z.enum(TRACKS).optional(),
    subject: z.enum(SUBJECTS),
    /** Who wrote it: "owner", a reviewer id, or "agent:<name>" for agent drafts. */
    author: z.string().min(1),
    /** What the reviewer sees in the blind packet. */
    prompt: z.string().min(1),
    /** Revealed only on the key sheet, after the blind part. */
    key: z
      .object({
        answer: z.string().optional(),
        /** Relative tolerance for numerical answers (0.01 = 1 %). */
        tolerance: z.number().nonnegative().optional(),
        labels: z.record(z.string(), z.string()).optional(),
        solution: z.string().optional(),
      })
      .strict()
      .default({}),
    /** For `rate` sets: the explanation the reviewer rates (shown in the packet). */
    explanation: z.string().optional(),
    /** For `knowledge_entry` sets: the entry's content hash, bound into every review. */
    entryHash: sha256.optional(),
  })
  .strict();
export type Item = z.infer<typeof itemSchema>;

export const setSchema = z
  .object({
    kind: z.literal("eie-review-set"),
    id: z.string().regex(slug),
    setKind: z.enum(SET_KINDS),
    capability: z.enum(["knowledge", "EIE-01", "EIE-02", "EIE-03", "EIE-04", "EIE-05"]),
    description: z.string().min(1),
    synthetic: z.boolean(),
    /** Label fields reviewers fill in, for `label` sets (e.g. format, target, chapter). */
    labelFields: z.array(z.string().regex(/^[a-z][a-z_]{0,30}$/)).default([]),
    items: z.array(itemSchema).min(1),
  })
  .strict()
  .superRefine((s, ctx) => {
    const seen = new Set<string>();
    for (const [i, it] of s.items.entries()) {
      if (seen.has(it.id))
        ctx.addIssue({ code: "custom", path: ["items", i, "id"], message: "duplicate item id" });
      seen.add(it.id);
      if (s.synthetic && !it.prompt.startsWith("[SYNTHETIC"))
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "prompt"],
          message: "items of a synthetic set start with [SYNTHETIC",
        });
      if (s.setKind !== "knowledge_entry" && !it.track)
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "track"],
          message: "items name their track",
        });
      if (s.setKind === "knowledge_entry" && !it.entryHash)
        ctx.addIssue({
          code: "custom",
          path: ["items", i],
          message: "knowledge entries carry entryHash",
        });
      if (s.setKind === "rate" && !it.explanation)
        ctx.addIssue({
          code: "custom",
          path: ["items", i],
          message: "rate items carry an explanation",
        });
      if (s.setKind === "solve" && it.key.answer === undefined)
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "key"],
          message: "solve items carry key.answer",
        });
      if (s.setKind === "label")
        for (const f of s.labelFields)
          if (it.key.labels?.[f] === undefined)
            ctx.addIssue({
              code: "custom",
              path: ["items", i, "key", "labels"],
              message: `label items carry key.labels.${f}`,
            });
    }
    if (s.setKind === "label" && s.labelFields.length === 0)
      ctx.addIssue({
        code: "custom",
        path: ["labelFields"],
        message: "label sets name their fields",
      });
  });
export type ReviewSet = z.infer<typeof setSchema>;

export const assignmentSchema = z
  .object({
    item: z.string(),
    version: z.number().int().positive(),
    itemHash: sha256,
    reviewer: personIdSchema,
    role: z.enum(["reviewer", "adjudicator"]),
    assignedOn: date,
  })
  .strict();
export type Assignment = z.infer<typeof assignmentSchema>;

export const assignmentFileSchema = z
  .object({
    kind: z.literal("eie-review-assignments"),
    set: z.string(),
    seed: z.string(),
    assignments: z.array(assignmentSchema),
  })
  .strict();
export type AssignmentFile = z.infer<typeof assignmentFileSchema>;

/** One reviewer's answer for one item: the blind part, then the checklist. */
export const responseSchema = z
  .object({
    item: z.string(),
    version: z.number().int().positive(),
    /** Hash of what the reviewer was shown (core.ts `shownHash`), never of the key. */
    shownHash: sha256,
    /** Blind part. */
    answer: z.string().nullable().default(null),
    labels: z.record(z.string(), z.string()).default({}),
    minutes: z.number().nonnegative().nullable().default(null),
    recognised: z.boolean().default(false),
    /** After the key sheet. */
    checklist: z.record(z.string(), z.boolean().nullable()).default({}),
    decision: z.enum(DECISIONS).nullable().default(null),
    reason: z.string().default(""),
    note: z.string().default(""),
  })
  .strict();
export type Response = z.infer<typeof responseSchema>;

export const formSchema = z
  .object({
    kind: z.literal("eie-review-form"),
    set: z.string(),
    reviewer: personIdSchema,
    role: z.enum(["reviewer", "adjudicator"]),
    /** The reviewer confirms these by setting them true. */
    declarations: z
      .object({ noAiTools: z.boolean(), workedAlone: z.boolean(), noConflict: z.boolean() })
      .strict(),
    submittedOn: date.nullable().default(null),
    responses: z.array(responseSchema),
  })
  .strict();
export type Form = z.infer<typeof formSchema>;

/** An adjudicator's ruling on one item. Evidence is a computation or a cited source. */
export const rulingSchema = z
  .object({
    item: z.string(),
    version: z.number().int().positive(),
    itemHash: sha256,
    adjudicator: personIdSchema,
    decision: z.enum(DECISIONS),
    /** A fixed code, so reports can show it without leaking content; details go in evidence. */
    reason: z.enum(RULING_REASONS),
    evidence: z
      .object({
        kind: z.enum(["computation", "source"]),
        detail: z.string().min(10, "evidence names the computation or the cited source"),
      })
      .strict(),
    ruledOn: date,
  })
  .strict();
export type Ruling = z.infer<typeof rulingSchema>;

export const rulingFileSchema = z
  .object({
    kind: z.literal("eie-review-rulings"),
    set: z.string(),
    rulings: z.array(rulingSchema),
  })
  .strict();
