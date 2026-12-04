import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { agreement, fleissKappa, wilson } from "./agreement.ts";
import { nextLine, verifyChain, type AuditLine } from "./audit.ts";
import {
  adjudicationQueue,
  assign,
  checkForm,
  eligible,
  incomplete,
  itemHash,
  matchesKey,
  nextSteps,
  openLoad,
  shownHash,
} from "./core.ts";
import { knowledgeSet, reviewRecords } from "./knowledge.ts";
import { blankForm, blindPacket, keySheet } from "./packets.ts";
import { setReport, workload } from "./report.ts";
import {
  CHECKLIST,
  ENTRY_CHECKLIST,
  registrySchema,
  reviewerIdSchema,
  rulingSchema,
  setSchema,
  type Assignment,
  type Form,
  type Registry,
  type Response,
  type ReviewSet,
  type Ruling,
} from "./schema.ts";
import {
  audit,
  initStore,
  readAudit,
  readSet,
  requireRecorded,
  unrecorded,
  writeSet,
} from "./store.ts";
import type { Envelope } from "../knowledge/schema.ts";

// Every item here is synthetic test data; none is a real benchmark item.
const SHA = "a".repeat(64);
const D = "2026-12-04";
const reviewer = (slug: string, extra: Partial<Registry["reviewers"][number]> = {}) => ({
  id: `reviewer:${slug}`,
  roles: ["reviewer", "adjudicator"],
  subjects: ["physics"],
  tracks: ["JEE_MAIN", "NEET_UG"],
  status: "active",
  appointedBy: "owner",
  appointedOn: "2026-12-01",
  agreement: { path: `agreements/${slug}.pdf`, sha256: SHA },
  calibrated: true,
  ...extra,
});

function registry(...people: ReturnType<typeof reviewer>[]): Registry {
  return registrySchema.parse({ kind: "eie-reviewer-registry", version: 1, reviewers: people });
}

function solveSet(n = 4, synthetic = true): ReviewSet {
  return setSchema.parse({
    kind: "eie-review-set",
    id: "syn-solve",
    setKind: "solve",
    capability: "EIE-03",
    description: "synthetic solve set",
    synthetic,
    items: Array.from({ length: n }, (_, i) => ({
      id: `syn.q${i + 1}`,
      version: 1,
      track: "JEE_MAIN",
      subject: "physics",
      author: "agent:drafter",
      prompt: `[SYNTHETIC] A 2 kg body moves at ${i + 1} m/s. Kinetic energy in J?`,
      key: { answer: String((i + 1) ** 2), solution: "KE = m v^2 / 2" },
    })),
  });
}

const four = registry(reviewer("asha"), reviewer("bilal"), reviewer("chen"), reviewer("devi"));

function respond(set: ReviewSet, itemId: string, over: Partial<Response> = {}): Response {
  const item = set.items.find((i) => i.id === itemId)!;
  const checklist = Object.fromEntries(
    (set.setKind === "knowledge_entry" ? ENTRY_CHECKLIST : CHECKLIST).map((c) => [c, true]),
  );
  return {
    item: item.id,
    version: item.version,
    shownHash: shownHash(item),
    answer: item.key.answer ?? null,
    labels: {},
    minutes: 6,
    recognised: false,
    checklist,
    decision: "accept",
    reason: "",
    note: "",
    ...over,
  };
}

function form(set: ReviewSet, who: string, responses: Response[], submittedOn = D): Form {
  return {
    kind: "eie-review-form",
    set: set.id,
    reviewer: who as Form["reviewer"],
    role: "reviewer",
    declarations: { noAiTools: true, workedAlone: true, noConflict: true },
    submittedOn,
    responses,
  };
}

/** Forms where every assigned reviewer accepts every item with the key answer. */
function allAccept(set: ReviewSet, as: readonly Assignment[]): Form[] {
  const people = [...new Set(as.map((a) => a.reviewer))];
  return people.map((p) =>
    form(
      set,
      p,
      as.filter((a) => a.reviewer === p).map((a) => respond(set, a.item)),
    ),
  );
}

function ruling(set: ReviewSet, adjudicator: string, over: Partial<Ruling> = {}): Ruling {
  return {
    item: set.items[0]!.id,
    version: set.items[0]!.version,
    itemHash: itemHash(set.items[0]!),
    adjudicator: adjudicator as Ruling["adjudicator"],
    decision: "accept",
    reason: "reviewer_error",
    evidence: { kind: "computation", detail: "KE = 0.5 * 2 * 1^2 = 1 J" },
    ruledOn: "2026-12-05",
    ...over,
  };
}

describe("reviewer ids", () => {
  it("accepts pseudonymous people and refuses obvious agent and model names (a typing guard)", () => {
    expect(reviewerIdSchema.safeParse("reviewer:asha").success).toBe(true);
    expect(reviewerIdSchema.safeParse("reviewer:r-07").success).toBe(true);
    for (const bad of [
      "reviewer:claude",
      "reviewer:physics-agent",
      "reviewer:gpt-4",
      "reviewer:eie",
      "agent:x",
      "asha",
    ])
      expect(reviewerIdSchema.safeParse(bad).success, bad).toBe(false);
  });

  it("requires owner appointment and a recorded agreement", () => {
    const r = reviewer("asha") as Record<string, unknown>;
    const parse = (x: unknown) =>
      registrySchema.safeParse({ kind: "eie-reviewer-registry", version: 1, reviewers: [x] })
        .success;
    expect(parse({ ...r, appointedBy: "reviewer:bilal" })).toBe(false);
    const noAgreement = { ...r };
    delete noAgreement.agreement;
    expect(parse(noAgreement)).toBe(false);
  });
});

describe("sets and rulings", () => {
  it("synthetic items must say so, and solve items need a key", () => {
    const s = solveSet(1);
    expect(
      setSchema.safeParse({ ...s, items: [{ ...s.items[0], prompt: "real-looking" }] }).success,
    ).toBe(false);
    expect(setSchema.safeParse({ ...s, items: [{ ...s.items[0], key: {} }] }).success).toBe(false);
  });

  it("a ruling's reason is a fixed code, so free text cannot reach reports", () => {
    const s = solveSet(1);
    expect(rulingSchema.safeParse(ruling(s, "owner")).success).toBe(true);
    expect(rulingSchema.safeParse({ ...ruling(s, "owner"), reason: "key is 4 J" }).success).toBe(
      false,
    );
  });
});

describe("assignment", () => {
  it("is deterministic for a seed, gives two different people per item and balances load", () => {
    const set = solveSet(8);
    const a = assign(set, four, { seed: "s1", date: D });
    const b = assign(set, four, { seed: "s1", date: D });
    expect(a).toEqual(b);
    expect(a.unassigned).toEqual([]);
    for (const item of set.items) {
      const who = a.assignments.filter((x) => x.item === item.id).map((x) => x.reviewer);
      expect(new Set(who).size).toBe(2);
    }
    const counts = new Map<string, number>();
    for (const x of a.assignments) counts.set(x.reviewer, (counts.get(x.reviewer) ?? 0) + 1);
    expect([...counts.values()]).toEqual([4, 4, 4, 4]);
  });

  it("excludes authors (owner:x is the owner), conflicts, uncalibrated, paused, wrong subject and track", () => {
    const set = solveSet(1);
    const reg = registry(
      reviewer("asha"),
      reviewer("bilal", { calibrated: false }),
      reviewer("chen", { status: "paused" }),
      reviewer("devi", { subjects: ["chemistry"] }),
      reviewer("esha", { tracks: ["CBSE"] }),
      reviewer("farid", { conflicts: ["agent:drafter"] }),
      reviewer("gita", { conflicts: ["owner"] }),
    );
    expect(eligible(reg, set.items[0]!, "reviewer").sort()).toEqual([
      "reviewer:asha",
      "reviewer:gita",
    ]);
    const authored = { ...set.items[0]!, author: "reviewer:asha" };
    expect(eligible(reg, authored, "reviewer").sort()).toEqual(["reviewer:farid", "reviewer:gita"]);
    const owners = { ...set.items[0]!, author: "owner:darwin" };
    expect(eligible(reg, owners, "reviewer").sort()).toEqual(["reviewer:asha", "reviewer:farid"]);
  });

  it("never pairs two reviewers who declared a conflict with each other", () => {
    const set = solveSet(3);
    const reg = registry(
      reviewer("asha", { conflicts: ["reviewer:bilal"] }),
      reviewer("bilal"),
      reviewer("chen"),
    );
    const { assignments } = assign(set, reg, { seed: "x", date: D });
    for (const item of set.items) {
      const who = new Set(assignments.filter((a) => a.item === item.id).map((a) => a.reviewer));
      expect(who.has("reviewer:asha") && who.has("reviewer:bilal")).toBe(false);
    }
  });

  it("respects workload caps, including kept assignments on a re-run", () => {
    const set = solveSet(3);
    const capped = registry(
      reviewer("asha", { maxOpenItems: 1 }),
      reviewer("bilal", { maxOpenItems: 1 }),
    );
    const first = assign(set, capped, { seed: "x", date: D });
    expect(first.assignments).toHaveLength(2);
    expect(first.unassigned).toHaveLength(2);
    const more = registry(
      reviewer("asha", { maxOpenItems: 1 }),
      reviewer("bilal", { maxOpenItems: 1 }),
      reviewer("chen", { maxOpenItems: 1 }),
      reviewer("devi", { maxOpenItems: 1 }),
    );
    const again = assign(set, more, { seed: "x", date: D, existing: first.assignments });
    const counts = new Map<string, number>();
    for (const a of again.assignments) counts.set(a.reviewer, (counts.get(a.reviewer) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBe(1);
  });

  it("keeps existing assignments while eligible, and drops a reviewer who was removed", () => {
    const set = solveSet(2);
    const first = assign(set, four, { seed: "a", date: D });
    const again = assign(set, four, {
      seed: "different",
      date: "2026-12-05",
      existing: first.assignments,
    });
    expect(again.assignments).toEqual(first.assignments);
    const gone = first.assignments[0]!.reviewer.slice("reviewer:".length);
    const reg = registry(
      ...["asha", "bilal", "chen", "devi"].map((s) =>
        reviewer(s, s === gone ? { status: "removed" } : {}),
      ),
    );
    const after = assign(set, reg, { seed: "a", date: "2026-12-06", existing: first.assignments });
    expect(after.assignments.some((a) => a.reviewer === `reviewer:${gone}`)).toBe(false);
    expect(after.dropped.length).toBeGreaterThan(0);
  });

  it("finished reviews in this set do not count as open load on a re-run", () => {
    const set = solveSet(2);
    const capped = registry(
      ...["asha", "bilal", "chen", "devi"].map((n) => reviewer(n, { maxOpenItems: 1 })),
    );
    const first = assign(solveSet(1), capped, { seed: "x", date: D });
    const forms = allAccept(set, first.assignments);
    const again = assign(set, capped, {
      seed: "x",
      date: D,
      existing: first.assignments,
      forms,
    });
    expect(again.unassigned).toEqual([]);
  });

  it("counts open load across sets from incomplete counted assignments", () => {
    const set = solveSet(2);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const open = openLoad([{ set, assignments, forms: [] }], four);
    expect([...open.values()].reduce((a, b) => a + b, 0)).toBe(4);
    const done = openLoad([{ set, assignments, forms: allAccept(set, assignments) }], four);
    expect(done.size).toBe(0);
  });
});

describe("packets", () => {
  it("the blind packet never contains the key, the solution or the author", () => {
    const set = solveSet(3);
    const packet = blindPacket(set, "reviewer:asha", set.items);
    for (const item of set.items) {
      expect(packet).toContain(item.prompt);
      expect(packet).not.toContain(`Key: ${item.key.answer}`);
    }
    expect(packet).not.toContain("KE = m v^2 / 2");
    expect(packet).not.toContain("agent:drafter");
    expect(keySheet(set, "reviewer:asha", set.items)).toContain("KE = m v^2 / 2");
  });

  it("the blank form binds items by what the reviewer sees, never by a hash covering the key", () => {
    const set = solveSet(2);
    const text = blankForm(set, "reviewer:asha", "reviewer", set.items);
    expect(text).toContain(shownHash(set.items[0]!));
    expect(text).not.toContain(itemHash(set.items[0]!));
    expect(text).toContain("noAiTools: false");
    const otherKey = { ...set.items[0]!, key: { answer: "999" } };
    expect(shownHash(otherKey)).toBe(shownHash(set.items[0]!));
  });
});

describe("forms", () => {
  const set = solveSet(2);
  const { assignments } = assign(set, four, { seed: "s", date: D });
  const who = assignments.find((a) => a.item === "syn.q1")!.reviewer;

  it("refuses forms without declarations, or for items not assigned to the reviewer", () => {
    const f = form(set, who, [respond(set, "syn.q1")]);
    expect(checkForm(f, set, assignments).errors).toEqual([]);
    expect(
      checkForm({ ...f, declarations: { ...f.declarations, noAiTools: false } }, set, assignments)
        .errors,
    ).toHaveLength(1);
    const outsider = four.reviewers
      .map((r) => r.id)
      .find((id) => !assignments.some((a) => a.item === "syn.q1" && a.reviewer === id))!;
    expect(
      checkForm({ ...f, reviewer: outsider as Form["reviewer"] }, set, assignments).errors.length,
    ).toBeGreaterThan(0);
  });

  it("an accept needs every checklist answer true; other decisions need a reason", () => {
    expect(incomplete(set, respond(set, "syn.q1"))).toEqual([]);
    const no = { ...respond(set, "syn.q1").checklist, key_correct: false };
    expect(incomplete(set, respond(set, "syn.q1", { checklist: no }))).toContain(
      "an accept needs every checklist answer true",
    );
    expect(incomplete(set, respond(set, "syn.q1", { decision: "revise" }))).toContain("reason");
    expect(incomplete(set, respond(set, "syn.q1", { answer: null }))).toContain("blind answer");
  });

  it("matches blind answers to keys only when clearly the same", () => {
    const item = set.items[0]!; // key "1"
    const m = (key: string, answer: string) =>
      matchesKey(set, { ...item, key: { answer: key } }, respond(set, item.id, { answer }));
    expect(m("1", "1.005")).toBe(true);
    expect(m("1", "1.2")).toBe(false);
    expect(m("1", "2/2")).toBe(true);
    expect(m("2 × 10^3 J", "2000 J")).toBe(true);
    expect(m("A, C", "c and a")).toBe(true);
    expect(m("A, C", "A")).toBe(false);
    // Prefix readings that must not match (independent review, 2026-12-04).
    for (const [key, answer] of [
      ["2√3", "2"],
      ["4π", "4"],
      ["2, 3", "2"],
      ["1,000", "1"],
      ["2 m", "2 cm"],
      ["4", "4 or 9"],
      ["Ca", "a, c"],
      ["1", "1.005 J"],
    ] as const)
      expect(m(key, answer), `${key} vs ${answer}`).toBe(false);
  });
});

describe("workflow", () => {
  it("two accepts with matching blind answers make an item ready to freeze", () => {
    const set = solveSet(2);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const st = nextSteps(set, four, assignments, allAccept(set, assignments), []);
    expect(st.map((s) => s.state)).toEqual(["ready_to_freeze", "ready_to_freeze"]);
  });

  it("a reviewer removed after assignment no longer counts", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const forms = allAccept(set, assignments);
    const gone = assignments[0]!.reviewer;
    const reg = registry(
      ...["asha", "bilal", "chen", "devi"].map((s) =>
        reviewer(s, `reviewer:${s}` === gone ? { status: "removed" } : {}),
      ),
    );
    const st = nextSteps(set, reg, assignments, forms, [])[0]!;
    expect(st.state).toBe("unassigned");
    expect(st.why.join(" ")).toContain("no longer eligible");
  });

  it("an assignment that names the item's author never counts", () => {
    const set = solveSet(1);
    const authored = { ...set, items: [{ ...set.items[0]!, author: "reviewer:asha" }] };
    const hash = itemHash(authored.items[0]!);
    const as: Assignment[] = ["reviewer:asha", "reviewer:bilal"].map((r) => ({
      item: "syn.q1",
      version: 1,
      itemHash: hash,
      reviewer: r as Assignment["reviewer"],
      role: "reviewer",
      assignedOn: D,
    }));
    const forms = as.map((a) => form(authored, a.reviewer, [respond(authored, "syn.q1")]));
    expect(nextSteps(authored, four, as, forms, [])[0]!.state).toBe("unassigned");
  });

  it("a disagreement waits for a ruling by an eligible adjudicator", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, "syn.q1")]),
      form(set, r2!, [respond(set, "syn.q1", { answer: "4" })]),
    ];
    const st = nextSteps(set, four, assignments, forms, []);
    expect(st[0]!.state).toBe("adjudication");
    expect(st[0]!.why.join(" ")).toContain("does not match the key");

    const queue = adjudicationQueue(set, four, st);
    expect(queue[0]!.candidates).not.toContain(r1);
    expect(queue[0]!.candidates).toContain("owner");
    const outsider = queue[0]!.candidates.find((c) => c !== "owner")!;
    const state = (rs: Ruling[]) => nextSteps(set, four, assignments, forms, rs)[0]!.state;

    expect(state([ruling(set, r1!)])).toBe("adjudication"); // a reviewer
    expect(state([ruling(set, "reviewer:ghost")])).toBe("adjudication"); // not in the registry
    expect(state([ruling(set, outsider)])).toBe("ready_to_freeze");
    // An invalid ruling does not hide a valid one.
    expect(state([ruling(set, "reviewer:ghost"), ruling(set, outsider)])).toBe("ready_to_freeze");
    // Valid rulings that disagree settle nothing.
    expect(state([ruling(set, outsider), ruling(set, "owner", { decision: "reject" })])).toBe(
      "adjudication",
    );
  });

  it("a reviewer whose assignment was dropped cannot adjudicate the item", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const others = four.reviewers.map((r) => r.id).filter((id) => id !== r1 && id !== r2);
    // r1 declares a conflict with r2 and is dropped; a third reviewer takes the place.
    const reg = registry(
      ...four.reviewers.map((r) =>
        reviewer(r.id.slice("reviewer:".length), r.id === r1 ? { conflicts: [r2!] } : {}),
      ),
    );
    const extra: Assignment = { ...assignments[0]!, reviewer: others[0] as Assignment["reviewer"] };
    // r2 listed first, so r1 is the one dropped for the conflict.
    const as = [assignments[1]!, assignments[0]!, extra];
    const forms = [
      form(set, r1!, [respond(set, "syn.q1")]),
      form(set, r2!, [respond(set, "syn.q1", { answer: "4" })]),
      form(set, others[0]!, [respond(set, "syn.q1")]),
    ];
    const st = nextSteps(set, reg, as, forms, []);
    expect(st[0]!.state).toBe("adjudication");
    expect(adjudicationQueue(set, reg, st)[0]!.candidates).not.toContain(r1);
    expect(nextSteps(set, reg, as, forms, [ruling(set, r1!)])[0]!.state).toBe("adjudication");
  });

  it("ignores responses for an older version of the item", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const forms = allAccept(set, assignments);
    const changed = {
      ...set,
      items: [{ ...set.items[0]!, version: 2, prompt: "[SYNTHETIC] changed" }],
    };
    expect(nextSteps(changed, four, assignments, forms, [])[0]!.state).toBe("unassigned");
  });

  it("a reviewer who recognised the item sends it to adjudication", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, "syn.q1")]),
      form(set, r2!, [respond(set, "syn.q1", { recognised: true })]),
    ];
    expect(nextSteps(set, four, assignments, forms, [])[0]!.state).toBe("adjudication");
  });

  it("one response per person: blind part first, later checklist; a changed blind answer is flagged", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const blindOnly = respond(set, "syn.q1", { decision: null, checklist: {} });
    const forms = [
      form(set, r1!, [blindOnly], "2026-12-04"),
      form(set, r1!, [respond(set, "syn.q1")], "2026-12-05"),
      form(set, r2!, [respond(set, "syn.q1")], "2026-12-05"),
    ];
    expect(nextSteps(set, four, assignments, forms, [])[0]!.state).toBe("ready_to_freeze");
    const ag = agreement(set, four, assignments, forms).find((a) => a.measure === "decision")!;
    expect(ag.items).toBe(1);

    const changed = [
      form(
        set,
        r1!,
        [respond(set, "syn.q1", { answer: "7", decision: null, checklist: {} })],
        "2026-12-04",
      ),
      form(set, r1!, [respond(set, "syn.q1")], "2026-12-05"),
      form(set, r2!, [respond(set, "syn.q1")], "2026-12-05"),
    ];
    const st = nextSteps(set, four, assignments, changed, [])[0]!;
    expect(st.state).toBe("adjudication");
    expect(st.why.join(" ")).toContain("changed a blind answer");
  });

  it("a resubmitted form never pairs a reviewer with themself in agreement", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const rej = respond(set, "syn.q1", { decision: "reject", reason: "unclear" });
    const forms = [
      form(set, r1!, [rej], "2026-12-04"),
      form(set, r1!, [rej], "2026-12-05"),
      form(set, r2!, [respond(set, "syn.q1")]),
    ];
    const ag = agreement(set, four, assignments, forms).find((a) => a.measure === "decision")!;
    expect(ag).toMatchObject({ items: 1, agreed: 0 });
  });
});

describe("agreement statistics", () => {
  it("Wilson interval matches known values", () => {
    const [lo, hi] = wilson(8, 10)!;
    expect(lo).toBeCloseTo(0.4902, 3);
    expect(hi).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toBeNull();
  });

  it("Fleiss' kappa: perfect, undefined and a worked example", () => {
    expect(
      fleissKappa([
        ["a", "a"],
        ["b", "b"],
      ]),
    ).toBe(1);
    expect(
      fleissKappa([
        ["a", "a"],
        ["a", "a"],
      ]),
    ).toBeNull();
    // 3 agree "a", 1 agree "b", 1 split: P̄ = 0.8; p_a = 7/10, p_b = 3/10; Pe = 0.58; κ = 0.22/0.42.
    const k = fleissKappa([
      ["a", "a"],
      ["a", "a"],
      ["a", "a"],
      ["b", "b"],
      ["a", "b"],
    ])!;
    expect(k).toBeCloseTo(0.22 / 0.42, 10);
  });

  it("reports agreement per measure for complete reviews", () => {
    const set = solveSet(4);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const ag = agreement(set, four, assignments, allAccept(set, assignments));
    const decision = ag.find((a) => a.measure === "decision")!;
    expect(decision.items).toBe(4);
    expect(decision.rawAgreement).toBe(1);
  });
});

describe("audit log", () => {
  it("detects an edited, removed or reordered line", () => {
    const lines: AuditLine[] = [];
    for (const action of ["store.created", "set.saved", "assigned"])
      lines.push(nextLine(lines.at(-1) ?? null, { action, actor: "owner", at: D }));
    expect(verifyChain(lines)).toEqual([]);
    expect(
      verifyChain([lines[0]!, { ...lines[1]!, actor: "reviewer:asha" }, lines[2]!]).length,
    ).toBeGreaterThan(0);
    expect(verifyChain([lines[0]!, lines[2]!]).length).toBeGreaterThan(0);
    expect(verifyChain([lines[1]!, lines[0]!, lines[2]!]).length).toBeGreaterThan(0);
  });
});

describe("store", () => {
  const dirs: string[] = [];
  const fresh = () => {
    const d = mkdtempSync(join(tmpdir(), "eie-review-"));
    dirs.push(d);
    initStore(d, { synthetic: true, date: D });
    return d;
  };
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

  it("refuses a real store inside this repository", () => {
    expect(() =>
      initStore(join(process.cwd(), "tmp-real-store-should-not-exist"), {
        synthetic: false,
        date: D,
      }),
    ).toThrow(/outside this repository/);
  });

  it("round-trips sets, accepts only synthetic sets in a synthetic store and refuses a broken audit log", () => {
    const dir = fresh();
    const set = solveSet(2);
    writeSet(dir, set, "owner", D);
    expect(readSet(dir, set.id)).toEqual(set);
    expect(() => writeSet(dir, { ...set, synthetic: false }, "owner", D)).toThrow(/synthetic/);
    expect(readAudit(dir)).toHaveLength(2);
    const log = join(dir, "audit.jsonl");
    writeFileSync(log, readFileSync(log, "utf8").replace('"set.saved"', '"set.edited"'));
    expect(() => audit(dir, { action: "x", actor: "owner", at: D })).toThrow(/audit log is broken/);
  });

  it("refuses a changed key or solution without a new version", () => {
    const dir = fresh();
    const set = solveSet(1);
    writeSet(dir, set, "owner", D);
    const quiet = {
      ...set,
      items: [{ ...set.items[0]!, key: { ...set.items[0]!.key, solution: "changed" } }],
    };
    expect(() => writeSet(dir, quiet, "owner", D)).toThrow(/needs a new version/);
    writeSet(dir, { ...quiet, items: [{ ...quiet.items[0]!, version: 2 }] }, "owner", D);
    expect(readSet(dir, set.id).items[0]!.version).toBe(2);
  });

  it("an item dropped and re-added cannot come back changed at the same version", () => {
    const dir = fresh();
    const set = solveSet(2);
    writeSet(dir, set, "owner", D);
    writeSet(dir, { ...set, items: [set.items[1]!] }, "owner", D);
    const changed = { ...set.items[0]!, key: { ...set.items[0]!.key, solution: "changed" } };
    expect(() => writeSet(dir, { ...set, items: [changed, set.items[1]!] }, "owner", D)).toThrow(
      /needs a new version/,
    );
    expect(() =>
      writeSet(dir, { ...set, items: [{ ...changed, version: 0 + 1 }] }, "owner", D),
    ).toThrow(/needs a new version/);
    writeSet(dir, { ...set, items: [{ ...changed, version: 2 }, set.items[1]!] }, "owner", D);
    expect(() =>
      writeSet(
        dir,
        { ...set, items: [{ ...set.items[0]!, version: 1 }, set.items[1]!] },
        "owner",
        D,
      ),
    ).not.toThrow(); // the unchanged version 1 is the same content saved before
  });

  it("notices hand edits of tracked files until they are recorded", () => {
    const dir = fresh();
    const set = solveSet(1);
    writeSet(dir, set, "owner", D);
    expect(unrecorded(dir, set.id)).toEqual([]);
    writeFileSync(
      join(dir, "rulings", `${set.id}.yaml`),
      stringify({ kind: "eie-review-rulings", set: set.id, rulings: [ruling(set, "owner")] }),
    );
    expect(unrecorded(dir, set.id)).toEqual([`rulings/${set.id}.yaml`]);
    expect(() => requireRecorded(dir, set.id)).toThrow(/record/);
    audit(dir, { action: "files.recorded", actor: "owner", at: D, set: set.id });
    expect(unrecorded(dir, set.id)).toEqual([]);
    expect(() => readSet(dir, "../escape")).toThrow(/not a set id/);
  });
});

describe("reports", () => {
  it("contain counts, states, ids and fixed codes, but no item text, keys, answers or ruling evidence", () => {
    const set = solveSet(3);
    const { assignments } = assign(set, four, { seed: "s", date: D });
    const [r1] = assignments.filter((a) => a.item === "syn.q1").map((a) => a.reviewer);
    const forms = allAccept(set, assignments).map((f) =>
      f.reviewer === r1
        ? {
            ...f,
            responses: f.responses.map((r) =>
              r.item === "syn.q1" ? { ...r, answer: "4", note: "I think the key is 1 J" } : r,
            ),
          }
        : f,
    );
    const outsider = adjudicationQueue(set, four, nextSteps(set, four, assignments, forms, []))[0]!
      .candidates[0]!;
    const json = JSON.stringify(setReport(set, four, assignments, forms, [ruling(set, outsider)]));
    for (const secret of ["SYNTHETIC", "KE = ", "key is 1 J", "1^2", '"answer"'])
      expect(json).not.toContain(secret);
    expect(json).toContain("reviewer_error");
    const w = workload(
      [set],
      new Map([[set.id, assignments]]),
      new Map([[set.id, forms]]),
      new Map(),
    );
    expect(w.reduce((n, r) => n + r.completeAsReviewer, 0)).toBe(6);
  });
});

describe("Knowledge Layer bridge", () => {
  const entry = {
    id: "phy.const.synthetic-test",
    version: 3,
    status: "draft",
    provenance: { origin: "eie_authored", author: "agent:drafter", source: "eie-own" },
    permittedUses: ["display"],
    reviews: [],
    statement: "synthetic",
  } as unknown as Envelope;

  it("builds a set bound to the entry hash, without the author; only the owner settles a disagreement", () => {
    const { set, skipped } = knowledgeSet([entry, { ...entry, id: "zz.unknown" } as Envelope], {
      id: "kl-test",
      description: "t",
    });
    expect(skipped.map((s) => s.id)).toEqual(["zz.unknown"]);
    expect(set.items[0]!.subject).toBe("physics");
    expect(set.items[0]!.prompt).not.toContain("reviews");
    expect(set.items[0]!.prompt).not.toContain("agent:drafter");
    const { assignments } = assign(set, four, { seed: "k", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, entry.id)]),
      form(set, r2!, [respond(set, entry.id, { decision: "revise", reason: "units wrong" })]),
    ];
    const st = nextSteps(set, four, assignments, forms, []);
    expect(adjudicationQueue(set, four, st)[0]!.candidates).toEqual(["owner"]);
    const third = four.reviewers.map((r) => r.id).find((id) => id !== r1 && id !== r2)!;
    const r = (who: string) =>
      ruling(set, who, { evidence: { kind: "source", detail: "CODATA 2018 table" } });
    expect(nextSteps(set, four, assignments, forms, [r(third)])[0]!.state).toBe("adjudication");
    expect(nextSteps(set, four, assignments, forms, [r("owner")])[0]!.state).toBe(
      "ready_to_freeze",
    );

    const records = reviewRecords(set, four, assignments, forms, [r(third), r("owner")], () => D);
    expect(records.map((x) => [x.reviewer, x.outcome])).toEqual([
      [r1, "accept"],
      [r2, "revise"],
      ["owner", "accept"],
    ]);
    expect(records.every((x) => x.contentHash === set.items[0]!.entryHash)).toBe(true);
  });

  it("an entry the owner wrote (owner:x) has no adjudicator and no owner ruling record", () => {
    const owned = {
      ...entry,
      provenance: { ...(entry as { provenance: object }).provenance, author: "owner:darwin" },
    } as unknown as Envelope;
    const { set } = knowledgeSet([owned], { id: "kl-owned", description: "t" });
    const { assignments } = assign(set, four, { seed: "k", date: D });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, entry.id)]),
      form(set, r2!, [respond(set, entry.id, { decision: "reject", reason: "wrong" })]),
    ];
    const st = nextSteps(set, four, assignments, forms, []);
    expect(adjudicationQueue(set, four, st)[0]!.candidates).toEqual([]);
    const records = reviewRecords(set, four, assignments, forms, [ruling(set, "owner")], () => D);
    expect(records.some((x) => x.reviewer === "owner")).toBe(false);
  });
});
