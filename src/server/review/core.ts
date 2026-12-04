/**
 * Review workflow logic: hashing, eligibility, assignment, form checks,
 * blind-answer matching and the next step for every item. Pure functions;
 * the file store and CLI are in store.ts and scripts/review.ts.
 *
 * Rules applied here (docs/reviewers/README.md, INFRASTRUCTURE.md):
 * - two different people review every item version; never its author, never
 *   someone with a declared conflict, never a paused, removed or
 *   uncalibrated reviewer. Eligibility is checked against the registry as it
 *   is now, every time, not only when the assignment was made;
 * - a form counts only for the exact item version it saw;
 * - one response per person per item: the blind part comes from that
 *   person's earliest form that has it, the checklist and decision from the
 *   latest; a blind answer changed later sends the item to adjudication;
 * - a review is complete only with the blind part, every checklist answer and
 *   a decision; an accept needs every checklist answer true;
 * - disagreements go to an eligible adjudicator who did not review or write
 *   the item; for Knowledge Layer entries only the owner settles a
 *   disagreement (as src/server/knowledge/check.ts enforces).
 *
 * These rules hold for what is in the store. They do not stop someone with
 * write access to the store from editing it; the owner keeps the store
 * outside agents' reach (INFRASTRUCTURE.md §2).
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

const sha = (v: unknown) => createHash("sha256").update(canonical(v)).digest("hex");

/** SHA-256 of everything about an item, key included. Never sent to reviewers. */
export function itemHash(item: Item): string {
  return sha(item);
}

/**
 * SHA-256 of what a reviewer is shown (no key, no solution, no author), so a
 * form can be bound to the item version without letting anyone recover the
 * key from the hash by trying candidates.
 */
export function shownHash(item: Item): string {
  return sha({
    id: item.id,
    version: item.version,
    track: item.track,
    subject: item.subject,
    prompt: item.prompt,
    explanation: item.explanation,
    entryHash: item.entryHash,
  });
}

/** SHA-256 of a whole set, recorded when the set is saved and when it is frozen. */
export function setHash(set: ReviewSet): string {
  return sha(set);
}

export function checklistFor(kind: SetKind): readonly string[] {
  return kind === "knowledge_entry" ? ENTRY_CHECKLIST : CHECKLIST;
}

/** The person behind an author or reviewer id ("owner:x" is the owner), as check.ts reads it. */
export const person = (who: string): string =>
  who === "owner" || who.startsWith("owner:") ? "owner" : who;

function rank(seed: string, ...parts: string[]): string {
  return createHash("sha256")
    .update([seed, ...parts].join("\u0000"))
    .digest("hex");
}

/** People who may review (or adjudicate) this item now, before workload limits. */
export function eligible(
  registry: Registry,
  item: Item,
  role: "reviewer" | "adjudicator",
  exclude: ReadonlySet<string> = new Set(),
): string[] {
  const author = person(item.author);
  return registry.reviewers
    .filter(
      (r) =>
        r.status === "active" &&
        r.calibrated &&
        r.roles.includes(role) &&
        r.subjects.includes(item.subject) &&
        (item.track === undefined || r.tracks.includes(item.track)) &&
        r.id !== author &&
        !r.conflicts.includes(item.author) &&
        !r.conflicts.includes(author) &&
        !exclude.has(r.id),
    )
    .map((r) => r.id);
}

const pairConflict = (registry: Registry, a: string, b: string) => {
  const ca = registry.reviewers.find((r) => r.id === a)?.conflicts ?? [];
  const cb = registry.reviewers.find((r) => r.id === b)?.conflicts ?? [];
  return ca.includes(b) || cb.includes(a);
};

/**
 * The reviewers assigned to the item's current version who are still
 * eligible under the registry as it is now, and not in conflict with an
 * earlier one. Only their reviews count.
 */
export function countedReviewers(
  item: Item,
  registry: Registry,
  assignments: readonly Assignment[],
): { counted: string[]; dropped: { reviewer: string; why: string }[] } {
  const hash = itemHash(item);
  const ok = new Set(eligible(registry, item, "reviewer"));
  const counted: string[] = [];
  const dropped: { reviewer: string; why: string }[] = [];
  for (const a of assignments) {
    if (a.item !== item.id || a.itemHash !== hash || a.role !== "reviewer") continue;
    if (counted.includes(a.reviewer)) continue;
    if (!ok.has(a.reviewer))
      dropped.push({
        reviewer: a.reviewer,
        why: "no longer eligible (registry status, calibration, author or conflict)",
      });
    else if (counted.some((c) => pairConflict(registry, c, a.reviewer)))
      dropped.push({ reviewer: a.reviewer, why: "declared a conflict with the other reviewer" });
    else counted.push(a.reviewer);
  }
  return { counted, dropped };
}

export type AssignResult = {
  assignments: Assignment[];
  unassigned: { item: string; why: string }[];
  dropped: { item: string; reviewer: string; why: string }[];
};

/**
 * Deterministic assignment: items in seed order, each to the two eligible
 * reviewers with the fewest open items (ties broken by the seed), never two
 * reviewers who declared a conflict with each other, never above a
 * reviewer's cap. Existing assignments for the same item version are kept
 * while the reviewer is still eligible, and count toward the cap.
 * `openLoad` is open items in other sets (see `openLoad`).
 */
export function assign(
  set: ReviewSet,
  registry: Registry,
  opts: {
    seed: string;
    date: string;
    existing?: readonly Assignment[];
    openLoad?: ReadonlyMap<string, number>;
    /** Returned forms for this set, so finished reviews do not count as open load. */
    forms?: readonly Form[];
  },
): AssignResult {
  const load = new Map(opts.openLoad ?? []);
  const cap = new Map(registry.reviewers.map((r) => [r.id, r.maxOpenItems]));
  const existing = opts.existing ?? [];
  const out: Assignment[] = [];
  const unassigned: AssignResult["unassigned"] = [];
  const dropped: AssignResult["dropped"] = [];
  const kept = new Map<string, string[]>();
  for (const item of set.items) {
    const { counted, dropped: d } = countedReviewers(item, registry, existing);
    kept.set(item.id, counted);
    dropped.push(...d.map((x) => ({ item: item.id, ...x })));
    const finished = new Set(
      responsesFor(item, opts.forms ?? [], "reviewer", set)
        .filter(({ r }) => incomplete(set, r).length === 0)
        .map(({ by }) => by),
    );
    for (const r of counted) if (!finished.has(r)) load.set(r, (load.get(r) ?? 0) + 1);
  }
  const items = [...set.items].sort((a, b) =>
    rank(opts.seed, a.id).localeCompare(rank(opts.seed, b.id)),
  );
  for (const item of items) {
    const hash = itemHash(item);
    const chosen = [...(kept.get(item.id) ?? [])];
    for (const r of chosen) {
      const a = existing.find(
        (x) =>
          x.item === item.id && x.itemHash === hash && x.role === "reviewer" && x.reviewer === r,
      );
      if (a) out.push(a);
    }
    while (chosen.length < REVIEWS_PER_ITEM) {
      const candidates = eligible(registry, item, "reviewer", new Set(chosen))
        .filter((id) => (load.get(id) ?? 0) < (cap.get(id) ?? 0))
        .filter((id) => chosen.every((c) => !pairConflict(registry, id, c)))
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
  // Keep assignments for older versions as history: they no longer count,
  // but the people in them may not adjudicate later versions (involvedIn).
  const currentHashes = new Set(set.items.map((i) => itemHash(i)));
  out.push(...existing.filter((a) => !currentHashes.has(a.itemHash)));
  return { assignments: out, unassigned, dropped };
}

/** Problems that make a form unusable, and warnings about individual responses. */
export function checkForm(
  form: Form,
  set: ReviewSet,
  assignments: readonly Assignment[],
  registry?: Registry,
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
    else if (registry && form.role === "reviewer" && current(item, r)) {
      const { counted } = countedReviewers(item, registry, assignments);
      if (!counted.includes(form.reviewer))
        warnings.push(
          `${r.item}: ${form.reviewer} is no longer eligible for it; the review does not count`,
        );
    }
    if (!current(item, r))
      warnings.push(`${r.item}: form is for another version of the item; ignored`);
  }
  return { errors, warnings };
}

/** True when the response belongs to the item's current version. */
export function current(item: Item, r: Response): boolean {
  return r.version === item.version && r.shownHash === shownHash(item);
}

/** Why a response is not yet a complete review (empty = complete). */
export function incomplete(set: ReviewSet, r: Response): string[] {
  const missing: string[] = [];
  if (!blindDone(set, r)) missing.push(set.setKind === "solve" ? "blind answer" : "blind labels");
  for (const c of checklistFor(set.setKind))
    if (r.checklist[c] === undefined || r.checklist[c] === null) missing.push(`checklist ${c}`);
  if (!r.decision) missing.push("decision");
  if (r.decision && r.decision !== "accept" && !r.reason.trim()) missing.push("reason");
  if (r.decision === "accept" && checklistFor(set.setKind).some((c) => r.checklist[c] !== true))
    missing.push("an accept needs every checklist answer true");
  return missing;
}

/** True when the blind part of a response is filled in. */
export function blindDone(set: ReviewSet, r: Response): boolean {
  if (set.setKind === "solve") return r.answer !== null && r.answer.trim() !== "";
  if (set.setKind === "label") return set.labelFields.every((f) => !!r.labels[f]?.trim());
  return true;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * A whole answer read as a number with an optional unit: "2.5", "-3e8",
 * "4/3", "2 × 10^3 J". Returns null unless the entire string is a number
 * followed by nothing or a unit-like word, so "2√3", "4π", "2, 3", "1,000"
 * or "4 or 9" are not read as numbers.
 */
function parseNumber(s: string): { value: number; unit: string } | null {
  const t = s.trim().replace(/\s*×\s*10\s*\^?\s*/g, "e");
  const m =
    /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?(?:\s+([A-Za-zΩµ°%][A-Za-z0-9Ωµ°%/^*·.-]*))?$/i.exec(
      t,
    );
  if (!m) return null;
  const value = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  return Number.isFinite(value) ? { value, unit: m[3] ?? "" } : null;
}

const OPTIONS = /^[A-E](?:\s*(?:,|\band\b|&)\s*[A-E])*$/i;
/** Option letters as a sorted set ("C, a" → "A,C"), only for single letters or separated lists. */
function options(s: string): string | null {
  const t = s.trim();
  if (!OPTIONS.test(t)) return null;
  return [
    ...new Set(
      t
        .replace(/\band\b/gi, " ")
        .toUpperCase()
        .match(/[A-E]/g) ?? [],
    ),
  ]
    .sort()
    .join(",");
}

/**
 * Does a blind answer match the key? null when there is nothing to compare.
 * Anything that is not clearly the same answer (the same number within the
 * tolerance with exactly the same unit text, the same set of option letters,
 * or the same text) counts as not matching, which sends the item to
 * adjudication rather than letting a wrong answer through.
 */
export function matchesKey(set: ReviewSet, item: Item, r: Response): boolean | null {
  if (set.setKind === "solve") {
    const key = item.key.answer;
    if (key === undefined || r.answer === null) return null;
    const ko = options(key);
    if (ko !== null) return options(r.answer) === ko;
    const kn = parseNumber(key);
    const an = parseNumber(r.answer);
    if (kn && an) {
      if (kn.unit !== an.unit) return false;
      const tol = item.key.tolerance ?? 0.01;
      return kn.value === 0
        ? Math.abs(an.value) <= tol
        : Math.abs(an.value - kn.value) <= tol * Math.abs(kn.value);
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
  /** Everyone assigned to or responding for the item; none may adjudicate it. */
  involved: string[];
  complete: number;
  why: string[];
  adjudicator?: string;
};

export type PersonResponse = { by: string; r: Response; blindChanged: boolean };

const byDate = (a: Form, b: Form) => (a.submittedOn ?? "").localeCompare(b.submittedOn ?? "");

/**
 * One response per person for the item's current version. Forms are taken
 * in submission order (stable for equal dates). The blind part (answer,
 * labels, minutes) comes from the person's earliest form that has it, so a
 * reviewer can return the blind part first and the checklist later; the
 * checklist, decision and reason come from the latest form.
 */
export function responsesFor(
  item: Item,
  forms: readonly Form[],
  role: "reviewer" | "adjudicator",
  set: ReviewSet,
): PersonResponse[] {
  const per = new Map<string, Response[]>();
  for (const f of [...forms].filter((f) => f.role === role).sort(byDate))
    for (const r of f.responses)
      if (r.item === item.id && current(item, r))
        per.set(f.reviewer, [...(per.get(f.reviewer) ?? []), r]);
  return [...per.entries()].map(([by, rs]) => {
    const latest = rs.at(-1)!;
    const blind = rs.find((r) => blindDone(set, r)) ?? latest;
    const r: Response = {
      ...latest,
      answer: blind.answer,
      labels: blind.labels,
      minutes: blind.minutes ?? latest.minutes,
      recognised: rs.some((x) => x.recognised),
    };
    const blindChanged = rs.some(
      (x) =>
        x !== blind &&
        blindDone(set, x) &&
        (norm(x.answer ?? "") !== norm(blind.answer ?? "") ||
          set.labelFields.some((f) => norm(x.labels[f] ?? "") !== norm(blind.labels[f] ?? ""))),
    );
    return { by, r, blindChanged };
  });
}

/**
 * Everyone who has been assigned to the item (any version) or returned a
 * response for it: none of them may adjudicate it, even if their own
 * review no longer counts.
 */
export function involvedIn(
  item: Item,
  assignments: readonly Assignment[],
  forms: readonly Form[],
): string[] {
  return [
    ...new Set([
      ...assignments.filter((a) => a.item === item.id).map((a) => a.reviewer),
      ...forms.filter((f) => f.responses.some((r) => r.item === item.id)).map((f) => f.reviewer),
    ]),
  ];
}

/** Why a ruling cannot count (null = it counts). `involved`: people who may not adjudicate. */
export function rulingProblem(
  set: ReviewSet,
  registry: Registry,
  item: Item,
  ruling: Ruling,
  involved: readonly string[],
): string | null {
  const who = ruling.adjudicator;
  if (involved.includes(who))
    return `${who} was assigned to or reviewed this item and cannot adjudicate it`;
  if (person(who) === person(item.author)) return "the item's author cannot adjudicate it";
  if (set.setKind === "knowledge_entry")
    return who === "owner"
      ? null
      : "for Knowledge Layer entries only the owner's ruling settles a disagreement";
  if (who === "owner") return null;
  if (!eligible(registry, item, "adjudicator", new Set(involved)).includes(who))
    return `${who} is not an eligible adjudicator for this item (registry, role, subject, track, conflicts)`;
  return null;
}

/** The ruling that settles an item, or why none does. */
export function settlingRuling(
  set: ReviewSet,
  registry: Registry,
  item: Item,
  rulings: readonly Ruling[],
  involved: readonly string[],
): { ruling: Ruling | null; problems: string[] } {
  const hash = itemHash(item);
  const mine = rulings.filter(
    (x) => x.item === item.id && x.version === item.version && x.itemHash === hash,
  );
  const problems: string[] = [];
  const valid = mine.filter((x) => {
    const p = rulingProblem(set, registry, item, x, involved);
    if (p) problems.push(p);
    return !p;
  });
  if (new Set(valid.map((x) => x.decision)).size > 1)
    return {
      ruling: null,
      problems: [...problems, "valid rulings disagree; one must be withdrawn"],
    };
  const latest = [...valid].sort((a, b) => a.ruledOn.localeCompare(b.ruledOn)).at(-1) ?? null;
  return { ruling: latest, problems };
}

/**
 * The next step for every item:
 * - two counted reviewers complete, both accept, both blind answers match
 *   the key (solve/label sets), neither recognised the item and neither
 *   changed a blind answer → ready_to_freeze;
 * - otherwise, once two complete reviews exist → adjudication, until a
 *   valid ruling: accept → ready_to_freeze, revise → revise (a new version
 *   goes back to two fresh reviews), reject → rejected.
 */
export function nextSteps(
  set: ReviewSet,
  registry: Registry,
  assignments: readonly Assignment[],
  forms: readonly Form[],
  rulings: readonly Ruling[],
  /** Every returned form, counted or not, so anyone who responded is kept from adjudicating. */
  allForms: readonly Form[] = forms,
): ItemStatus[] {
  return set.items.map((item) => {
    const { counted: reviewers, dropped } = countedReviewers(item, registry, assignments);
    const notes = dropped.map((d) => `${d.reviewer}: ${d.why}`);
    const done = responsesFor(item, forms, "reviewer", set).filter(
      ({ by, r }) => reviewers.includes(by) && incomplete(set, r).length === 0,
    );
    const involved = involvedIn(item, assignments, allForms);
    const base = { item: item.id, reviewers, involved, complete: done.length };
    if (reviewers.length < REVIEWS_PER_ITEM)
      return {
        ...base,
        state: "unassigned" as const,
        why: ["fewer than two eligible reviewers assigned", ...notes],
      };
    if (done.length < REVIEWS_PER_ITEM)
      return {
        ...base,
        state: "in_review" as const,
        why: ["waiting for complete reviews", ...notes],
      };
    const why: string[] = [];
    for (const { by, r, blindChanged } of done) {
      if (r.decision !== "accept") why.push(`${by} chose ${r.decision}`);
      if (matchesKey(set, item, r) === false)
        why.push(`${by}'s blind answer does not match the key`);
      if (r.recognised) why.push(`${by} recognised the item`);
      if (blindChanged) why.push(`${by} changed a blind answer in a later form`);
    }
    if (why.length === 0) return { ...base, state: "ready_to_freeze" as const, why: [] };
    const { ruling, problems } = settlingRuling(set, registry, item, rulings, involved);
    if (!ruling) return { ...base, state: "adjudication" as const, why: [...why, ...problems] };
    const state =
      ruling.decision === "accept"
        ? "ready_to_freeze"
        : ruling.decision === "revise"
          ? "revise"
          : "rejected";
    return {
      ...base,
      state,
      why: [`ruled ${ruling.decision} (${ruling.reason})`],
      adjudicator: ruling.adjudicator,
    };
  });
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
          : eligible(registry, item, "adjudicator", new Set(s.involved));
      const owner =
        person(item.author) !== "owner" && !s.involved.includes("owner") ? ["owner"] : [];
      return { item: s.item, candidates: [...people, ...owner], why: s.why };
    });
}

/**
 * Open review items per person across sets: assigned to a counted reviewer
 * of the item's current version, whose review is not complete yet. Used for
 * workload caps across sets.
 */
export function openLoad(
  sets: readonly {
    set: ReviewSet;
    assignments: readonly Assignment[];
    forms: readonly Form[];
  }[],
  registry: Registry,
): Map<string, number> {
  const load = new Map<string, number>();
  for (const { set, assignments, forms } of sets)
    for (const item of set.items) {
      const { counted } = countedReviewers(item, registry, assignments);
      const done = new Set(
        responsesFor(item, forms, "reviewer", set)
          .filter(({ r }) => incomplete(set, r).length === 0)
          .map(({ by }) => by),
      );
      for (const r of counted) if (!done.has(r)) load.set(r, (load.get(r) ?? 0) + 1);
    }
  return load;
}
