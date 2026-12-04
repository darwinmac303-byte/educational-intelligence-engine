/**
 * EIE-02 integration (P1-M7): the classifier (v3, question-classifier.ts) with
 * three additions from the rest of the engine, all deterministic and explainable.
 *
 *   1. Feedback from solutions. When EIE-03 solves the question AND EIE-04
 *      verifies the solution, the concepts of the Knowledge Layer formulas it
 *      used become concept evidence ("solution uses phy.kin.s_from_u_a_t").
 *      An unverified or abstained solution adds nothing.
 *   2. Topic tags. Knowledge Layer sub-concepts (finer than a chapter) that
 *      the solution used, or whose terms appear in the stem, are reported as
 *      tags, but only under a parent concept the chosen chapter teaches in
 *      this track (concept cards), so a tag never crosses tracks or chapters.
 *   3. Concept graph. For a confident placement, the prerequisites
 *      (knowledge/concept-graph.yaml) of the concepts and sub-concepts the
 *      chosen chapter teaches are reported, if this track teaches them.
 *
 * Not yet called by the platform pipeline: P1-M7 builds and benchmarks it.
 *
 * The weight of solution evidence is hand-set before any measurement and not
 * tuned (docs/phase1/P1-M7_REPORT.md). Like v3, the result is a suggestion:
 * CLASSIFIER_RELEASE_GATE.met stays false until a human-reviewed blind set
 * (v4) meets the targets.
 */
import { tokenize, type SyllabusIndex } from "../classify.ts";
import { CONCEPT_CARDS, type TrackCode } from "../concepts/cards.ts";
import type { ConceptEvidence } from "../concepts/features.ts";
import { CONCEPTS } from "../concepts/library.ts";
import { classifyQuestion, type QuestionClassification } from "../question-classifier.ts";
import type { SolutionGraph } from "../qr/types.ts";
import { solveQuestion } from "../solver/solver.ts";
import { understand } from "../understand/understand.ts";
import { verifySolution } from "../verifier/verify.ts";

export const INTEGRATED_CLASSIFIER_VERSION = "eie-02/4";

/** Score of one solution concept: as strong as one specific two-word phrase. Hand-set. */
export const SOLUTION_EVIDENCE_WEIGHT = 1.0;

type KbFormula = {
  readonly id: string;
  readonly concepts: readonly string[];
};
export type IntegrationKnowledge = Parameters<typeof solveQuestion>[1] &
  Parameters<typeof verifySolution>[1] & {
    readonly subConcepts: readonly {
      readonly id: string;
      readonly parent: string;
      readonly terms: readonly string[];
    }[];
    readonly edges: readonly {
      readonly from: string;
      readonly to: string;
      readonly kind: string;
    }[];
  };

export type IntegratedClassification = {
  readonly version: string;
  readonly classification: QuestionClassification;
  /** What the solution contributed; absent when nothing was solved and verified. */
  readonly solution?: {
    readonly formulas: readonly string[];
    readonly concepts: readonly string[];
  };
  /** Sub-concept ids under concepts the chosen chapter teaches in this track. */
  readonly topics: readonly string[];
  /** Concepts the question's concepts need first (concept graph), not already present. */
  readonly prerequisites: readonly string[];
};

const LIBRARY = new Map(CONCEPTS.map((c) => [c.id, c]));

function verifiedFormulas(stem: string, kb: IntegrationKnowledge): string[] | undefined {
  const u = understand(stem);
  const out = solveQuestion({ stem, quantities: u.quantities, target: u.target }, kb);
  if (out.status !== "solved") return undefined;
  const graph: SolutionGraph = out.graph;
  const verdict = verifySolution({ graph, stem, quantities: u.quantities, target: u.target }, kb);
  if (verdict.status !== "verified") return undefined;
  return [...new Set(graph.nodes.flatMap((n) => (n.kind === "formula" && n.ref ? [n.ref] : [])))];
}

export function classifyWithEngine(
  index: SyllabusIndex,
  track: TrackCode,
  stem: string,
  kb: IntegrationKnowledge,
): IntegratedClassification {
  const formulas = verifiedFormulas(stem, kb);
  // Knowledge Layer formulas carry their concept ids (formulas.yaml `concepts`).
  const byId = new Map(
    (kb.formulas as unknown as readonly KbFormula[]).map((f) => [f.id, f] as const),
  );
  const solutionConcepts = new Set<string>();
  const solutionSubs = new Set<string>();
  for (const id of formulas ?? [])
    for (const c of byId.get(id)?.concepts ?? []) {
      if (LIBRARY.has(c)) solutionConcepts.add(c);
      else solutionSubs.add(c);
    }
  const extra: ConceptEvidence[] = [...solutionConcepts].map((id) => ({
    id,
    subject: LIBRARY.get(id)!.subject,
    score: SOLUTION_EVIDENCE_WEIGHT,
    evidence: [
      `solution uses ${(formulas ?? []).filter((f) => byId.get(f)?.concepts.includes(id)).join(", ")}`,
    ],
  }));
  const classification = classifyQuestion(index, track, stem, { extraEvidence: extra });

  // Topic tags: only under concepts the chosen chapter teaches in this track.
  const chapter = classification.candidates[0]?.chapterCode;
  const taught = new Set(
    classification.status === "classified" && chapter
      ? ((CONCEPT_CARDS[track] as Record<string, readonly string[]>)[chapter] ?? [])
      : [],
  );
  const words = ` ${tokenize(stem).join(" ")} `;
  const topics = kb.subConcepts
    .filter((s) => taught.has(s.parent))
    .filter(
      (s) =>
        solutionSubs.has(s.id) ||
        s.terms.some((t) => {
          const k = tokenize(t).join(" ");
          return k.length > 0 && words.includes(` ${k} `);
        }),
    )
    .map((s) => s.id)
    .sort();

  // Prerequisites: only for a confident placement, only from the concepts (and their
  // sub-concepts) that the chosen chapter teaches, and only prerequisites this track
  // teaches somewhere (concept cards), so another track's or subject's concept never
  // appears (CLAUDE.md §5.4).
  const inTrack = new Set(
    Object.values(CONCEPT_CARDS[track] as Record<string, readonly string[]>).flat(),
  );
  const parentOf = new Map(kb.subConcepts.map((s) => [s.id, s.parent]));
  const taughtInTrack = (id: string) => inTrack.has(parentOf.get(id) ?? id);
  const present = new Set(
    [
      ...classification.concepts.map((c) => c.id),
      ...solutionConcepts,
      ...solutionSubs,
      ...topics,
    ].filter((id) => taught.has(parentOf.get(id) ?? id)),
  );
  const prerequisites = [
    ...new Set(
      kb.edges
        .filter(
          (e) =>
            e.kind === "prerequisite" &&
            present.has(e.to) &&
            !present.has(e.from) &&
            taughtInTrack(e.from),
        )
        .map((e) => e.from),
    ),
  ].sort();

  return {
    version: INTEGRATED_CLASSIFIER_VERSION,
    classification,
    ...(formulas && formulas.length
      ? { solution: { formulas, concepts: [...solutionConcepts].sort() } }
      : {}),
    topics,
    prerequisites,
  };
}
