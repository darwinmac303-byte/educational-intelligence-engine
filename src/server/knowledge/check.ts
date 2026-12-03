/**
 * Integrity rules of the Knowledge Layer, beyond each store's schema. Pure:
 * the caller supplies the concept library, the per-track syllabus chapters
 * and concept cards, and the source registry, so tests can pin every rule.
 *
 * Errors block the build; warnings are reported. Nothing here can mark an
 * entry as reviewed: review status comes only from human review records.
 */
import { permittedUses, type ContentTier, type ContentUse } from "../content/policy.ts";
import { toSourceRights, type SourceEntry } from "../content/registry.ts";
import {
  freeVariables,
  parseExpression as parse,
  parseUnit,
  sameDimension,
  solutionGraphSchema,
  validateGraph,
  type Dimension,
} from "../engine/index.ts";
import { dimensionOf, unitDimension } from "./dimensions.ts";
import { entryContentHash } from "./hash.ts";
import {
  HUMAN_REVIEWED,
  type ConceptEdge,
  type Constant,
  type Element,
  type Envelope,
  type FactCard,
  type Formula,
  type Misconception,
  type SolutionBankEntry,
  type SubConcept,
  type Track,
} from "./schema.ts";

export type KnowledgeBase = {
  readonly subConcepts: readonly SubConcept[];
  readonly edges: readonly ConceptEdge[];
  readonly formulas: readonly Formula[];
  readonly constants: readonly Constant[];
  readonly elements: readonly Element[];
  readonly factCards: readonly FactCard[];
  readonly misconceptions: readonly Misconception[];
  readonly solutionBank: readonly SolutionBankEntry[];
};

export type KnowledgeContext = {
  /** Concept library: id → subject. */
  readonly concepts: ReadonlyMap<string, string>;
  /** Per track: chapter code → concept ids on that chapter's card. Absent track = no syllabus map. */
  readonly cards: Readonly<Partial<Record<Track, Readonly<Record<string, readonly string[]>>>>>;
  readonly sources: ReadonlyMap<string, SourceEntry>;
  /** Reviewers the owner has appointed (knowledge/reviewers.yaml); "owner" is always allowed. */
  readonly reviewers: ReadonlySet<string>;
  /** Date for licence validity (YYYY-MM-DD). */
  readonly onDate?: string;
};

export type KnowledgeIssue = {
  readonly id: string;
  readonly severity: "error" | "warning";
  readonly message: string;
};

export type KnowledgeReport = {
  readonly issues: KnowledgeIssue[];
  /** Entry id → uses actually allowed today (entry's permittedUses ∩ source licence). */
  readonly effectiveUses: ReadonlyMap<string, ContentUse[]>;
};

/** Which registry tier each origin must come from. */
const ORIGIN_TIERS: Readonly<Record<Envelope["provenance"]["origin"], readonly ContentTier[]>> = {
  eie_engineering: ["internal"],
  owner_authored: ["internal"],
  official_public_data: ["official_public"],
};

const subjectOfId = (id: string): string | undefined =>
  ({ phy: "physics", che: "chemistry", mat: "mathematics", bio: "biology" })[
    id.split(".")[0] ?? ""
  ];

/** Person behind an author or reviewer id, so an author cannot review their own entry. */
const person = (who: string): string =>
  who === "owner" || who.startsWith("owner:") ? "owner" : who;

export function allEntries(k: KnowledgeBase): readonly Envelope[] {
  return [
    ...k.subConcepts,
    ...k.formulas,
    ...k.constants,
    ...k.elements,
    ...k.factCards,
    ...k.misconceptions,
    ...k.solutionBank,
  ];
}

export function checkKnowledge(k: KnowledgeBase, ctx: KnowledgeContext): KnowledgeReport {
  const issues: KnowledgeIssue[] = [];
  const err = (id: string, message: string) => issues.push({ id, severity: "error", message });
  const warn = (id: string, message: string) => issues.push({ id, severity: "warning", message });
  const effectiveUses = new Map<string, ContentUse[]>();

  // ------------------------------------------------------------- envelopes
  const seen = new Set<string>();
  for (const e of allEntries(k)) {
    if (seen.has(e.id)) err(e.id, "duplicate id across the Knowledge Layer");
    seen.add(e.id);

    const source = ctx.sources.get(e.provenance.source);
    if (!source) {
      err(e.id, `provenance source ${e.provenance.source} is not in the registry`);
      effectiveUses.set(e.id, []);
    } else {
      if (!ORIGIN_TIERS[e.provenance.origin].includes(source.tier))
        err(e.id, `origin ${e.provenance.origin} cannot come from a ${source.tier} source`);
      // Effective uses are fixed when the seed is built, so a licence whose
      // validity depends on the date would go stale in the database.
      if (source.licences.some((l) => l.starts_on || l.expires_on))
        err(
          e.id,
          `source ${source.code} has a date-bounded licence; the seed cannot track its expiry yet`,
        );
      const granted = permittedUses(toSourceRights(source), ctx.onDate);
      effectiveUses.set(
        e.id,
        e.permittedUses.filter((u) => granted.includes(u)),
      );
    }
    if (e.provenance.origin === "official_public_data" && !e.provenance.citation)
      err(e.id, "official public data needs a citation");

    if (e.provenance.origin === "owner_authored" && person(e.provenance.author) !== "owner")
      err(e.id, "owner_authored entries must have the owner as author");
    checkReviews(e, ctx.reviewers, err, warn);
  }

  // ------------------------------------------------------------- concepts
  const sub = new Map(k.subConcepts.map((s) => [s.id, s]));
  const conceptExists = (id: string) => ctx.concepts.has(id) || sub.has(id);
  const libraryConceptOf = (id: string): string | undefined =>
    ctx.concepts.has(id) ? id : sub.get(id)?.parent;

  for (const s of k.subConcepts) {
    const parentSubject = ctx.concepts.get(s.parent);
    if (!parentSubject) err(s.id, `parent ${s.parent} is not a library concept`);
    if (!s.id.startsWith(`${s.parent}.`)) err(s.id, `id must start with its parent ${s.parent}.`);
    if (ctx.concepts.has(s.id)) err(s.id, "a sub-concept cannot reuse a library concept id");
  }

  for (const e of k.edges) {
    const at = `edge ${e.from} → ${e.to}`;
    if (!conceptExists(e.from)) err(at, `unknown concept ${e.from}`);
    if (!conceptExists(e.to)) err(at, `unknown concept ${e.to}`);
    if (e.from === e.to) err(at, "an edge cannot point to itself");
    if (HUMAN_REVIEWED.has(e.status))
      err(at, "edges carry no review records yet; keep them draft or agent_prechecked");
  }
  const cycle = prerequisiteCycle(k.edges);
  if (cycle) err(`edge ${cycle.join(" → ")}`, "prerequisite cycle");

  // ------------------------------------------------------------- track maps
  const checkTaught = (
    id: string,
    concepts: readonly string[],
    taughtIn: Partial<Record<Track, string[]>>,
  ) => {
    const roots = new Set(concepts.map(libraryConceptOf).filter((c): c is string => !!c));
    for (const [track, chapters] of Object.entries(taughtIn) as [Track, string[]][]) {
      const cards = ctx.cards[track];
      if (!cards) {
        err(id, `${track} has no syllabus map yet; it cannot be mapped`);
        continue;
      }
      for (const ch of chapters) {
        const card = Object.hasOwn(cards, ch) ? cards[ch] : undefined;
        if (!card) err(id, `${ch} is not a ${track} chapter`);
        else if (!card.some((c) => roots.has(c)))
          err(id, `${track} chapter ${ch} does not teach any of ${[...roots].join(", ")}`);
      }
    }
  };
  const checkConcepts = (id: string, subject: string, concepts: readonly string[]) => {
    for (const c of concepts) {
      if (!conceptExists(c)) err(id, `unknown concept ${c}`);
      else if (subjectOfId(c) !== subject) err(id, `concept ${c} is not ${subject}`);
    }
  };

  // ------------------------------------------------------------- formulas
  const formulas = new Map(k.formulas.map((f) => [f.id, f]));
  for (const f of k.formulas) {
    checkConcepts(f.id, f.subject, f.concepts);
    checkTaught(f.id, f.concepts, f.taughtIn);
    const dims: Record<string, Dimension> = {};
    const symbols = new Set<string>();
    for (const v of f.variables) {
      if (symbols.has(v.symbol)) err(f.id, `variable ${v.symbol} declared twice`);
      symbols.add(v.symbol);
      if (v.symbol === "pi" || v.symbol === "e") err(f.id, `${v.symbol} is a constant name`);
      try {
        dims[v.symbol] = unitDimension(v.unit);
      } catch (e) {
        err(f.id, `unit "${v.unit}" of ${v.symbol}: ${(e as Error).message}`);
      }
    }
    if (!symbols.has(f.defines))
      err(f.id, `defines ${f.defines}, which is not a declared variable`);
    let used: Set<string> | null = null;
    try {
      used = new Set(freeVariables(parse(f.expr)));
    } catch (e) {
      err(f.id, `expr does not parse: ${(e as Error).message}`);
    }
    if (used) {
      for (const v of used) if (!symbols.has(v)) err(f.id, `expr uses undeclared ${v}`);
      if (used.has(f.defines)) err(f.id, `expr uses ${f.defines}, the quantity it defines`);
      for (const v of symbols)
        if (v !== f.defines && !used.has(v)) warn(f.id, `variable ${v} is declared but unused`);
      const target = dims[f.defines];
      const got = dimensionOf(f.expr, dims);
      if (!got.ok) err(f.id, `dimension check: ${got.message}`);
      else if (target && !sameDimension(got.dim, target))
        err(f.id, `expr has dimension [${got.dim}] but ${f.defines} has [${target}]`);
    }
    for (const [v, [lo, hi]] of Object.entries(f.domains)) {
      if (!symbols.has(v)) err(f.id, `domain for undeclared ${v}`);
      if (lo !== null && hi !== null && lo > hi) err(f.id, `domain of ${v} is empty`);
    }
  }

  // ------------------------------------------------------------- constants, elements
  const constSymbols = new Set<string>();
  for (const c of k.constants) {
    if (constSymbols.has(c.symbol)) err(c.id, `constant symbol ${c.symbol} used twice`);
    constSymbols.add(c.symbol);
    try {
      parseUnit(c.unit);
    } catch (e) {
      err(c.id, `unit "${c.unit}": ${(e as Error).message}`);
    }
    if (c.uncertainty !== undefined && c.uncertainty >= Math.abs(c.value))
      err(c.id, "uncertainty is not smaller than the value");
  }
  const elementSymbols = new Set<string>();
  const atomicNumbers = new Set<number>();
  for (const el of k.elements) {
    if (elementSymbols.has(el.symbol)) err(el.id, `element ${el.symbol} listed twice`);
    if (atomicNumbers.has(el.atomicNumber))
      err(el.id, `atomic number ${el.atomicNumber} listed twice`);
    elementSymbols.add(el.symbol);
    atomicNumbers.add(el.atomicNumber);
    if (el.id !== `elem.${el.symbol.toLowerCase()}`)
      err(el.id, `id must be elem.${el.symbol.toLowerCase()}`);
  }
  // Atomic weight grows with atomic number for the light elements we list,
  // except the known inversions (Ar/K, Co/Ni, Te/I).
  const byZ = [...k.elements].sort((a, b) => a.atomicNumber - b.atomicNumber);
  const INVERSIONS = new Set(["Ar>K", "Co>Ni", "Te>I"]);
  for (let i = 1; i < byZ.length; i++) {
    const a = byZ[i - 1]!;
    const b = byZ[i]!;
    if (a.atomicWeight >= b.atomicWeight && !INVERSIONS.has(`${a.symbol}>${b.symbol}`))
      warn(b.id, `atomic weight not above ${a.symbol}'s; check the value`);
  }

  // ------------------------------------------------------------- fact cards, misconceptions
  for (const fc of k.factCards) {
    checkConcepts(fc.id, fc.subject, fc.concepts);
    checkTaught(fc.id, fc.concepts, fc.taughtIn);
  }
  for (const m of k.misconceptions) {
    if (!conceptExists(m.concept)) err(m.id, `unknown concept ${m.concept}`);
    if (m.wrongExpr !== undefined || m.formula !== undefined) {
      const f = m.formula ? formulas.get(m.formula) : undefined;
      if (!f) {
        err(m.id, "wrongExpr needs the formula it is a wrong version of");
      } else if (m.wrongExpr) {
        try {
          const vars = freeVariables(parse(m.wrongExpr));
          const declared = new Set(f.variables.map((v) => v.symbol));
          for (const v of vars)
            if (!declared.has(v)) err(m.id, `wrongExpr uses ${v}, not a variable of ${f.id}`);
          if (m.wrongExpr.replace(/\s+/g, "") === f.expr.replace(/\s+/g, ""))
            err(m.id, "wrongExpr is the formula itself");
        } catch (e) {
          err(m.id, `wrongExpr does not parse: ${(e as Error).message}`);
        }
        const root = libraryConceptOf(m.concept);
        if (root && !f.concepts.some((c) => libraryConceptOf(c) === root))
          warn(m.id, `formula ${f.id} is not under concept ${m.concept}`);
      }
    }
  }

  // ------------------------------------------------------------- solution bank
  const storeOf = new Map<string, string>([
    ...k.formulas.map((x) => [x.id, "formulas"] as const),
    ...k.constants.map((x) => [x.id, "constants"] as const),
    ...k.elements.map((x) => [x.id, "elements"] as const),
    ...k.factCards.map((x) => [x.id, "fact-cards"] as const),
    ...k.misconceptions.map((x) => [x.id, "misconceptions"] as const),
    ...k.subConcepts.map((x) => [x.id, "sub-concepts"] as const),
  ]);
  for (const s of k.solutionBank) {
    const g = solutionGraphSchema.safeParse(s.graph);
    if (!g.success) {
      err(
        s.id,
        `graph: ${g.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
      );
      continue;
    }
    for (const p of validateGraph(g.data)) err(s.id, `graph ${p.path}: ${p.message}`);
    for (const n of g.data.nodes) {
      if (!n.ref) continue;
      const store = storeOf.get(n.ref);
      if (!store) err(s.id, `graph node ${n.id} cites unknown entry ${n.ref}`);
      else if (!REF_STORES[n.kind]?.includes(store))
        err(s.id, `graph node ${n.id} (${n.kind}) cannot cite a ${store} entry`);
    }
  }

  return { issues, effectiveUses };
}

/** Which stores each solution-node kind may cite. */
const REF_STORES: Readonly<Record<string, readonly string[]>> = {
  formula: ["formulas"],
  constant: ["constants"],
  lookup: ["elements", "fact-cards"],
  compute: [],
  given: [],
  answer: [],
};

/**
 * Human review rules. A review counts only if its reviewer is the owner or
 * an appointed reviewer, it is not by the author, and it was given for the
 * entry's current version and content. Only each person's latest outcome
 * counts.
 *   reviewed     two accepts, no outstanding reject or revise
 *   adjudicated  two accepts, one of them the owner's (the adjudicator)
 *   approved     two accepts; over an outstanding reject or revise only
 *                with the owner's accept
 */
function checkReviews(
  e: Envelope,
  reviewers: ReadonlySet<string>,
  err: (id: string, m: string) => void,
  warn: (id: string, m: string) => void,
): void {
  const reviewedStatus = HUMAN_REVIEWED.has(e.status);
  const hash = entryContentHash(e);
  const latest = new Map<string, Envelope["reviews"][number]>();
  for (const r of e.reviews) {
    const who = person(r.reviewer);
    if (r.reviewer !== "owner" && !reviewers.has(r.reviewer)) {
      err(e.id, `${r.reviewer} is not an appointed reviewer (knowledge/reviewers.yaml)`);
      continue;
    }
    if (who === person(e.provenance.author)) {
      err(e.id, `${r.reviewer} authored this entry and cannot review it`);
      continue;
    }
    if (r.version !== e.version || r.contentHash !== hash) {
      (reviewedStatus ? err : warn)(
        e.id,
        `review by ${r.reviewer} was for another version or content of this entry`,
      );
      continue;
    }
    const prev = latest.get(who);
    if (!prev || r.date >= prev.date) latest.set(who, r);
  }
  if (!reviewedStatus) return;
  const outcomes = [...latest.entries()];
  const accepts = outcomes.filter(([, r]) => r.outcome === "accept").length;
  const objections = outcomes.some(([, r]) => r.outcome !== "accept");
  const ownerAccepts = latest.get("owner")?.outcome === "accept";
  if (accepts < 2) err(e.id, `status ${e.status} needs accept reviews from two different people`);
  if (e.status === "reviewed" && objections)
    err(e.id, "reviewed with an outstanding reject or revise; it needs adjudication");
  if (e.status === "adjudicated" && !ownerAccepts)
    err(e.id, "adjudicated needs the owner's accept as adjudicator");
  if (e.status === "approved" && objections && !ownerAccepts)
    err(e.id, "approved over a reject or revise review needs the owner's adjudication");
}

/** A prerequisite cycle as a list of concept ids, or null. */
export function prerequisiteCycle(edges: readonly ConceptEdge[]): string[] | null {
  const next = new Map<string, string[]>();
  for (const e of edges)
    if (e.kind === "prerequisite") next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const colour = new Map<string, 1 | 2>();
  const path: string[] = [];
  const visit = (n: string): string[] | null => {
    colour.set(n, 1);
    path.push(n);
    for (const m of next.get(n) ?? []) {
      const c = colour.get(m);
      if (c === 1) return [...path.slice(path.indexOf(m)), m];
      if (c === undefined) {
        const found = visit(m);
        if (found) return found;
      }
    }
    path.pop();
    colour.set(n, 2);
    return null;
  };
  for (const n of next.keys()) {
    if (colour.has(n)) continue;
    const found = visit(n);
    if (found) return found;
  }
  return null;
}
