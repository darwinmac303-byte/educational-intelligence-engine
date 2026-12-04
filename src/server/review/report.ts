/**
 * Reports the owner can share: counts, states, agreement and workload.
 * Never item text, keys, answers or names (reviewers appear by pseudonymous
 * id only). A report describes the review process; it is not evidence that a
 * release gate is met, which needs the frozen set and a single engine run.
 */
import { agreement, type Agreement } from "./agreement.ts";
import {
  incomplete,
  itemHash,
  matchesKey,
  nextSteps,
  responsesFor,
  type ItemStatus,
} from "./core.ts";
import type { Assignment, Form, Registry, ReviewSet, Ruling } from "./schema.ts";

export type Workload = {
  person: string;
  assignedAsReviewer: number;
  completeAsReviewer: number;
  open: number;
  adjudications: number;
  minutesRecorded: number;
  itemsWithMinutes: number;
  /** Blind answers that matched the key, of those compared (solve and label sets). */
  matchedKey: number;
  compared: number;
};

export function workload(
  sets: readonly ReviewSet[],
  assignments: ReadonlyMap<string, readonly Assignment[]>,
  forms: ReadonlyMap<string, readonly Form[]>,
  rulings: ReadonlyMap<string, readonly Ruling[]>,
): Workload[] {
  const rows = new Map<string, Workload>();
  const row = (p: string) => {
    let w = rows.get(p);
    if (!w) {
      w = {
        person: p,
        assignedAsReviewer: 0,
        completeAsReviewer: 0,
        open: 0,
        adjudications: 0,
        minutesRecorded: 0,
        itemsWithMinutes: 0,
        matchedKey: 0,
        compared: 0,
      };
      rows.set(p, w);
    }
    return w;
  };
  for (const set of sets) {
    const as = assignments.get(set.id) ?? [];
    const fs = forms.get(set.id) ?? [];
    for (const item of set.items) {
      const done = new Map(
        responsesFor(item, fs, "reviewer", set)
          .filter(({ r }) => incomplete(set, r).length === 0)
          .map(({ by, r }) => [by, r]),
      );
      for (const a of as.filter(
        (x) => x.item === item.id && x.itemHash === itemHash(item) && x.role === "reviewer",
      )) {
        const w = row(a.reviewer);
        w.assignedAsReviewer++;
        const r = done.get(a.reviewer);
        if (!r) {
          w.open++;
          continue;
        }
        w.completeAsReviewer++;
        if (r.minutes !== null) {
          w.minutesRecorded += r.minutes;
          w.itemsWithMinutes++;
        }
        const m = matchesKey(set, item, r);
        if (m !== null) {
          w.compared++;
          if (m) w.matchedKey++;
        }
      }
    }
    for (const ru of rulings.get(set.id) ?? []) row(ru.adjudicator).adjudications++;
  }
  return [...rows.values()].sort((a, b) => a.person.localeCompare(b.person));
}

export type SetReport = {
  set: string;
  setKind: string;
  capability: string;
  synthetic: boolean;
  items: number;
  states: Record<string, number>;
  adjudicationRate: number | null;
  agreement: Agreement[];
  recognisedByAReviewer: number;
  statuses: { item: string; state: string; why: string[] }[];
};

export function setReport(
  set: ReviewSet,
  registry: Registry,
  assignments: readonly Assignment[],
  forms: readonly Form[],
  rulings: readonly Ruling[],
  allForms: readonly Form[] = forms,
): SetReport {
  const statuses: ItemStatus[] = nextSteps(set, registry, assignments, forms, rulings, allForms);
  const states: Record<string, number> = {};
  for (const s of statuses) states[s.state] = (states[s.state] ?? 0) + 1;
  const reviewed = statuses.filter((s) => s.complete >= 2).length;
  const toAdjudicate = statuses.filter(
    (s) => s.state === "adjudication" || s.adjudicator !== undefined,
  ).length;
  const recognised = set.items.filter((item) =>
    responsesFor(item, forms, "reviewer", set).some(({ r }) => r.recognised),
  ).length;
  return {
    set: set.id,
    setKind: set.setKind,
    capability: set.capability,
    synthetic: set.synthetic,
    items: set.items.length,
    states,
    adjudicationRate: reviewed ? toAdjudicate / reviewed : null,
    agreement: agreement(set, registry, assignments, forms),
    recognisedByAReviewer: recognised,
    // Item ids and reasons only: reviewer ids, decisions and fixed ruling codes, never content.
    statuses: statuses.map((s) => ({ item: s.item, state: s.state, why: s.why })),
  };
}
