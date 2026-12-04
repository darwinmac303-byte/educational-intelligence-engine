/**
 * Review workflow logic: hashing, eligibility, assignment, form checks,
 * blind-answer matching and the next step for every item. Pure functions;
 * the file store and CLI are in store.ts and scripts/review.ts.
 *
 * Rules enforced here (docs/reviewers/README.md):
 * - two different people review every item version; never its author, never
 *   someone with a declared conflict, never a paused or removed reviewer;
 * - a form counts only for the exact item version and content hash it saw;
 * - a review is complete only with the blind part, every checklist answer and
 *   a decision; an accept needs every checklist answer true;
 * - disagreements go to an adjudicator who did not review or write the item;
 *   for Knowledge Layer entries only the owner settles a disagreement
 *   (as src/server/knowledge/check.ts enforces).
 */
import { createHash } from "node:crypto";
import { canonical } from "../knowledge/hash.ts";
import {
  CHECKLIST,
  ENTRY_CHECKLIST,
  type Assignment,
  type Form,
  type Item,
  type Registry,
  type Response,
  type ReviewSet,
  type Ruling,
  type SetKind,
} from "./schema.ts";

export const REVIEWS_PER_ITEM = 2;

/** SHA-256 of everything about an item a reviewer judges. */
export function itemHash(item: Item): string {
  return createHash("sha256").update(canonical(item)).digest("hex");
}

/** SHA-256 of a whole set, recorded when the owner freezes it. */
export function setHash(set: ReviewSet): string {
  return createHash("sha256").update(canonical(set)).digest("hex");
}

export function checklistFor(kind: SetKind): readonly string[] {
  return kind === "knowledge_entry" ? ENTRY_CHECKLIST : CHECKLIST;
}

function rank(seed: string, ...parts: string[]): string {
  return createHash("sha256")
    .update([seed, ...parts].join("\u0000"))
    .digest("hex");
}

/** People who may review (or adjudicate) this item, before workload limits. */
export function eligible(
  registry: Registry,
  item: Item,
  role: "reviewer" | "adjudicator",
  exclude: ReadonlySet<string> = new Set(),
): string[] {
  return registry.reviewers
    .filter(
      (r) =>
        r.status === "active" &&
        r.calibrated &&
        r.roles.includes(role) &&
        r.subjects.includes(item.subject) &&
        (item.track === undefined || r.tracks.includes(item.track)) &&
        r.id !== item.author &&
        !r.conflicts.includes(item.author) &&
        !exclude.has(r.id),
    )
    .map((r) => r.id);
}

export type AssignResult = {
  assignments: Assignment[];
  unassigned: { item: string; why: string }[];
};

/**
 * Deterministic assignment: items in seed order, each to the two eligible
 * reviewers with the fewest open items (ties broken by the seed), never two
 * reviewers who declared a conflict with each other, never above a
 * reviewer's cap. Existing assignments for the same item version are kept.
 */
export function assign(
  set: ReviewSet,
  registry: Registry,
  opts: {
    seed: string;
    date: string;
    existing?: readonly Assignment[];
    openLoad?: ReadonlyMap<string, number>;
  },
): AssignResult {
  const load = new Map(opts.openLoad ?? []);
  const cap = new Map(registry.reviewers.map((r) => [r.id, r.maxOpenItems]));
  const conflicts = new Map(registry.reviewers.map((r) => [r.id, new Set(r.conflicts)]));
  const out: Assignment[] = [];
  const unassigned: AssignResult["unassigned"] = [];
  const items = [...set.items].sort((a, b) =>
    rank(opts.seed, a.id).localeCompare(rank(opts.seed, b.id)),
  );
  for (const item of items) {
    const hash = itemHash(item);
    const kept = (opts.existing ?? []).filter(
      (a) => a.item === item.id && a.itemHash === hash && a.role === "reviewer",
    );
    const chosen = kept.map((a) => a.reviewer);
    out.push(...kept);
    while (chosen.length < REVIEWS_PER_ITEM) {
      const candidates = eligible(registry, item, "reviewer", new Set(chosen))
        .filter((id) => (load.get(id) ?? 0) < (cap.get(id) ?? 0))
        .filter((id) =>
          chosen.every((c) => !conflicts.get(id)?.has(c) && !conflicts.get(c)?.has(id)),
        )
        .sort(
          (a, b) =>
            (load.get(a) ?? 0) - (load.get(b) ?? 0) ||
            rank(opts.seed, item.id, a).localeCompare(rank(opts.seed, item.id, b)),
        );
      const next = candidates[0];
      if (!next) break;
      chosen.push(next);
      load.set(next, (load.get(next) ?? 0) + 1);
      out.push({
        item: item.id,
        version: item.version,
        itemHash: hash,
        reviewer: next,
        role: "reviewer",
        assignedOn: opts.date,
      });
    }
    if (chosen.length < REVIEWS_PER_ITEM)
      unassigned.push({
        item: item.id,
        why: `only ${chosen.length} eligible reviewer(s) for ${item.subject}${item.track ? `, ${item.track}` : ""} with capacity`,
      });
  }
  return { assignments: out, unassigned };
}

/** Problems that make a form unusable, and warnings about individual responses. */
export function checkForm(
  form: Form,
  set: ReviewSet,
  assignments: readonly Assignment[],
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (form.set !== set.id) errors.push(`form is for set ${form.set}, not ${set.id}`);
  const d = form.declarations;
  if (!d.noAiTools || !d.workedAlone || !d.noConflict)
    errors.push(
      "the reviewer has not confirmed all three declarations (no AI tools, worked alone, no conflict)",
    );
  if (!form.submittedOn) errors.push("the form has no submission date");
  const byId = new Map(set.items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  for (const r of form.responses) {
    if (seen.has(r.item)) errors.push(`${r.item}: answered twice in one form`);
    seen.add(r.item);
    const item = byId.get(r.item);
    if (!item) {
      errors.push(`${r.item}: not in set ${set.id}`);
      continue;
    }
    const mine = assignments.some(
      (a) => a.item === r.item && a.reviewer === form.reviewer && a.role === form.role,
    );
    if (!mine) errors.push(`${r.item}: not assigned to ${form.reviewer} as ${form.role}`);
    if (r.version !== item.version || r.itemHash !== itemHash(item))
      warnings.push(`${r.item}: form is for another version of the item; ignored`);
  }
  return { errors, warnings };
}

/** True when the response belongs to the item's current version. */
export function current(item: Item, r: Response): boolean {
  return r.version === item.version && r.itemHash === itemHash(item);
}

/** Why a response is not yet a complete review (empty = complete). */
export function incomplete(set: ReviewSet, r: Response): string[] {
  const missing: string[] = [];
  if (set.setKind === "solve" && (r.answer === null || r.answer.trim() === ""))
    missing.push("blind answer");
  if (set.setKind === "label")
    for (const f of set.labelFields) if (!r.labels[f]?.trim()) missing.push(`label ${f}`);
  for (const c of checklistFor(set.setKind))
    if (r.checklist[c] === undefined || r.checklist[c] === null) missing.push(`checklist ${c}`);
  if (!r.decision) missing.push("decision");
  if (r.decision && r.decision !== "accept" && !r.reason.trim()) missing.push("reason");
  if (r.decision === "accept" && checklistFor(set.setKind).some((c) => r.checklist[c] !== true))
    missing.push("an accept needs every checklist answer true");
  return missing;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function parseNumber(s: string): number | null {
  const t = s
    .trim()
    .replace(/×\s*10\^?/g, "e")
    .replace(/\s+/g, "");
  const frac = /^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)/.exec(t);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(t);
  return m ? Number(m[0]) : null;
}

/** Option letters as a sorted set ("C, a" → "A,C"), for MCQ keys. */
function options(s: string): string | null {
  const t = s.trim().toUpperCase();
  return /^[A-E](?:\s*(?:,|AND|&)?\s*[A-E])*$/.test(t)
    ? [...new Set(t.replace(/AND/g, " ").match(/[A-E]/g) ?? [])].sort().join(",")
    : null;
}

/** Does a blind answer match the key? null when there is nothing to compare. */
export function matchesKey(set: ReviewSet, item: Item, r: Response): boolean | null {
  if (set.setKind === "solve") {
    const key = item.key.answer;
    if (key === undefined || r.answer === null) return null;
    const ko = options(key);
    if (ko !== null) return options(r.answer) === ko;
    const kn = parseNumber(key);
    const an = parseNumber(r.answer);
    if (kn !== null && an !== null) {
      const tol = item.key.tolerance ?? 0.01;
      return kn === 0 ? Math.abs(an) <= tol : Math.abs(an - kn) <= tol * Math.abs(kn);
    }
    return norm(key) === norm(r.answer);
  }
  if (set.setKind === "label") {
    const labels = item.key.labels ?? {};
    return set.labelFields.every((f) => norm(labels[f] ?? "") === norm(r.labels[f] ?? ""));
  }
  return null;
}

export type ItemState =
  "unassigned" | "in_review" | "adjudication" | "ready_to_freeze" | "revise" | "rejected";

export type ItemStatus = {
  item: string;
  state: ItemState;
  reviewers: string[];
  complete: number;
  why: string[];
  adjudicator?: string;
};

/** Responses for one item from every form, for the item's current version only. */
export function responsesFor(
  item: Item,
  forms: readonly Form[],
  role: "reviewer" | "adjudicator",
): { by: string; r: Response }[] {
  return forms
    .filter((f) => f.role === role)
    .flatMap((f) =>
      f.responses
        .filter((r) => r.item === item.id && current(item, r))
        .map((r) => ({ by: f.reviewer, r })),
    );
}

/**
 * The next step for every item:
 * - both reviewers complete, both accept, and (for solve/label sets) both
 *   blind answers match the key → ready_to_freeze;
 * - otherwise, once two complete reviews exist → adjudication, until a
 *   valid ruling: accept → ready_to_freeze, revise → revise (a new version
 *   goes back to two fresh reviews), reject → rejected.
 */
export function nextSteps(
  set: ReviewSet,
  assignments: readonly Assignment[],
  forms: readonly Form[],
  rulings: readonly Ruling[],
): ItemStatus[] {
  return set.items.map((item) => {
    const hash = itemHash(item);
    const assigned = assignments.filter(
      (a) => a.item === item.id && a.itemHash === hash && a.role === "reviewer",
    );
    const reviewers = assigned.map((a) => a.reviewer);
    const done = responsesFor(item, forms, "reviewer").filter(
      ({ by, r }) => reviewers.includes(by) && incomplete(set, r).length === 0,
    );
    const people = new Set(done.map((d) => d.by));
    const base = { item: item.id, reviewers, complete: people.size };
    if (assigned.length < REVIEWS_PER_ITEM)
      return { ...base, state: "unassigned" as const, why: ["fewer than two reviewers assigned"] };
    if (people.size < REVIEWS_PER_ITEM)
      return { ...base, state: "in_review" as const, why: ["waiting for complete reviews"] };
    const why: string[] = [];
    for (const { by, r } of done) {
      if (r.decision !== "accept") why.push(`${by} chose ${r.decision}`);
      const m = matchesKey(set, item, r);
      if (m === false) why.push(`${by}'s blind answer does not match the key`);
      if (r.recognised) why.push(`${by} recognised the item`);
    }
    if (why.length === 0) return { ...base, state: "ready_to_freeze" as const, why: [] };
    const ruling = rulings.find(
      (x) => x.item === item.id && x.version === item.version && x.itemHash === hash,
    );
    if (!ruling) return { ...base, state: "adjudication" as const, why };
    const problem = rulingProblem(set, item, ruling, reviewers);
    if (problem) return { ...base, state: "adjudication" as const, why: [...why, problem] };
    const state =
      ruling.decision === "accept"
        ? "ready_to_freeze"
        : ruling.decision === "revise"
          ? "revise"
          : "rejected";
    return {
      ...base,
      state,
      why: [`ruled ${ruling.decision}: ${ruling.reason}`],
      adjudicator: ruling.adjudicator,
    };
  });
}

/** Why a ruling cannot count (null = it counts). */
export function rulingProblem(
  set: ReviewSet,
  item: Item,
  ruling: Ruling,
  reviewers: readonly string[],
): string | null {
  if (reviewers.includes(ruling.adjudicator))
    return `${ruling.adjudicator} reviewed this item and cannot adjudicate it`;
  if (ruling.adjudicator === item.author) return "the item's author cannot adjudicate it";
  if (set.setKind === "knowledge_entry" && ruling.adjudicator !== "owner")
    return "for Knowledge Layer entries only the owner's ruling settles a disagreement";
  return null;
}

/** Who may adjudicate each item now waiting for adjudication. */
export function adjudicationQueue(
  set: ReviewSet,
  registry: Registry,
  statuses: readonly ItemStatus[],
): { item: string; candidates: string[]; why: string[] }[] {
  const byId = new Map(set.items.map((i) => [i.id, i]));
  return statuses
    .filter((s) => s.state === "adjudication")
    .map((s) => {
      const item = byId.get(s.item)!;
      const people =
        set.setKind === "knowledge_entry"
          ? []
          : eligible(registry, item, "adjudicator", new Set(s.reviewers));
      const owner = item.author !== "owner" && !s.reviewers.includes("owner") ? ["owner"] : [];
      return { item: s.item, candidates: [...people, ...owner], why: s.why };
    });
}
