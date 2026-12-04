import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fleissKappa, wilson, agreement } from "./agreement.ts";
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
} from "./core.ts";
import { knowledgeSet, reviewRecords } from "./knowledge.ts";
import { blankForm, blindPacket, keySheet } from "./packets.ts";
import { setReport, workload } from "./report.ts";
import {
  CHECKLIST,
  ENTRY_CHECKLIST,
  registrySchema,
  reviewerIdSchema,
  setSchema,
  type Assignment,
  type Form,
  type Registry,
  type Response,
  type ReviewSet,
  type Ruling,
} from "./schema.ts";
import { audit, initStore, readAudit, readSet, writeSet } from "./store.ts";
import type { Envelope } from "../knowledge/schema.ts";

// Every item here is synthetic test data; none is a real benchmark item.
const SHA = "a".repeat(64);
const person = (slug: string, extra: Partial<Registry["reviewers"][number]> = {}) => ({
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

function registry(...people: ReturnType<typeof person>[]): Registry {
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

const four = registry(person("asha"), person("bilal"), person("chen"), person("devi"));

function respond(set: ReviewSet, itemId: string, over: Partial<Response> = {}): Response {
  const item = set.items.find((i) => i.id === itemId)!;
  const checklist = Object.fromEntries(
    (set.setKind === "knowledge_entry" ? ENTRY_CHECKLIST : CHECKLIST).map((c) => [c, true]),
  );
  return {
    item: item.id,
    version: item.version,
    itemHash: itemHash(item),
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

function form(set: ReviewSet, reviewer: string, responses: Response[]): Form {
  return {
    kind: "eie-review-form",
    set: set.id,
    reviewer: reviewer as Form["reviewer"],
    role: "reviewer",
    declarations: { noAiTools: true, workedAlone: true, noConflict: true },
    submittedOn: "2026-12-04",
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

describe("reviewer ids", () => {
  it("accepts pseudonymous people and refuses agents, models and the engine", () => {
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
    const r = person("asha") as Record<string, unknown>;
    expect(
      registrySchema.safeParse({
        kind: "eie-reviewer-registry",
        version: 1,
        reviewers: [{ ...r, appointedBy: "reviewer:bilal" }],
      }).success,
    ).toBe(false);
    const noAgreement = { ...r };
    delete noAgreement.agreement;
    expect(
      registrySchema.safeParse({
        kind: "eie-reviewer-registry",
        version: 1,
        reviewers: [noAgreement],
      }).success,
    ).toBe(false);
  });
});

describe("sets", () => {
  it("synthetic items must say so, and solve items need a key", () => {
    const s = solveSet(1);
    expect(
      setSchema.safeParse({ ...s, items: [{ ...s.items[0], prompt: "real-looking" }] }).success,
    ).toBe(false);
    expect(setSchema.safeParse({ ...s, items: [{ ...s.items[0], key: {} }] }).success).toBe(false);
  });
});

describe("assignment", () => {
  it("is deterministic for a seed, gives two different people per item and balances load", () => {
    const set = solveSet(8);
    const a = assign(set, four, { seed: "s1", date: "2026-12-04" });
    const b = assign(set, four, { seed: "s1", date: "2026-12-04" });
    expect(a).toEqual(b);
    expect(a.unassigned).toEqual([]);
    for (const item of set.items) {
      const who = a.assignments.filter((x) => x.item === item.id).map((x) => x.reviewer);
      expect(who).toHaveLength(2);
      expect(new Set(who).size).toBe(2);
    }
    const counts = new Map<string, number>();
    for (const x of a.assignments) counts.set(x.reviewer, (counts.get(x.reviewer) ?? 0) + 1);
    expect([...counts.values()]).toEqual([4, 4, 4, 4]);
  });

  it("excludes authors, conflicts, uncalibrated, paused, wrong-subject and wrong-track reviewers", () => {
    const set = solveSet(1);
    const reg = registry(
      person("asha"),
      person("bilal", { calibrated: false }),
      person("chen", { status: "paused" }),
      person("devi", { subjects: ["chemistry"] }),
      person("esha", { tracks: ["CBSE"] }),
      person("farid", { conflicts: ["agent:drafter"] }),
      person("gita"),
    );
    expect(eligible(reg, set.items[0]!, "reviewer").sort()).toEqual([
      "reviewer:asha",
      "reviewer:gita",
    ]);
    const authored = { ...set.items[0]!, author: "reviewer:asha" };
    // Farid's conflict was with the earlier author, so that reviewer becomes eligible.
    expect(eligible(reg, authored, "reviewer").sort()).toEqual(["reviewer:farid", "reviewer:gita"]);
  });

  it("never pairs two reviewers who declared a conflict with each other", () => {
    const set = solveSet(3);
    const reg = registry(
      person("asha", { conflicts: ["reviewer:bilal"] }),
      person("bilal"),
      person("chen"),
    );
    const { assignments } = assign(set, reg, { seed: "x", date: "2026-12-04" });
    for (const item of set.items) {
      const who = new Set(assignments.filter((a) => a.item === item.id).map((a) => a.reviewer));
      expect(who.has("reviewer:asha") && who.has("reviewer:bilal")).toBe(false);
    }
  });

  it("respects workload caps and reports what it could not assign", () => {
    const set = solveSet(3);
    const reg = registry(person("asha", { maxOpenItems: 1 }), person("bilal", { maxOpenItems: 1 }));
    const { assignments, unassigned } = assign(set, reg, { seed: "x", date: "2026-12-04" });
    expect(assignments).toHaveLength(2);
    expect(unassigned).toHaveLength(2);
  });

  it("keeps existing assignments for the same item version", () => {
    const set = solveSet(2);
    const first = assign(set, four, { seed: "a", date: "2026-12-04" });
    const again = assign(set, four, {
      seed: "different",
      date: "2026-12-05",
      existing: first.assignments,
    });
    expect(again.assignments).toEqual(first.assignments);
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

  it("the blank form is valid, bound to item hashes, and starts with false declarations", () => {
    const set = solveSet(2);
    const text = blankForm(set, "reviewer:asha", "reviewer", set.items);
    expect(text).toContain(itemHash(set.items[0]!));
    expect(text).toContain("noAiTools: false");
  });
});

describe("forms", () => {
  const set = solveSet(2);
  const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
  const who = assignments.find((a) => a.item === "syn.q1")!.reviewer;

  it("refuses forms without declarations, or for items not assigned to the reviewer", () => {
    const f = form(set, who, [respond(set, "syn.q1")]);
    expect(checkForm(f, set, assignments).errors).toEqual([]);
    expect(
      checkForm({ ...f, declarations: { ...f.declarations, noAiTools: false } }, set, assignments)
        .errors,
    ).toHaveLength(1);
    const other = assignments.find((a) => a.reviewer !== who && a.item === "syn.q1")!.reviewer;
    expect(
      checkForm({ ...f, reviewer: other as Form["reviewer"] }, set, assignments).errors,
    ).toEqual([]);
    const outsider = four.reviewers
      .map((r) => r.id)
      .find((id) => !assignments.some((a) => a.item === "syn.q1" && a.reviewer === id));
    if (outsider)
      expect(
        checkForm({ ...f, reviewer: outsider as Form["reviewer"] }, set, assignments).errors.length,
      ).toBeGreaterThan(0);
  });

  it("an accept needs every checklist answer true; other decisions need a reason", () => {
    expect(incomplete(set, respond(set, "syn.q1"))).toEqual([]);
    expect(
      incomplete(
        set,
        respond(set, "syn.q1", {
          checklist: { ...respond(set, "syn.q1").checklist, key_correct: false },
        }),
      ),
    ).toContain("an accept needs every checklist answer true");
    expect(incomplete(set, respond(set, "syn.q1", { decision: "revise" }))).toContain("reason");
    expect(incomplete(set, respond(set, "syn.q1", { answer: null }))).toContain("blind answer");
  });

  it("matches blind answers to keys: numbers with tolerance, fractions, option sets", () => {
    const item = set.items[0]!; // key "1"
    expect(matchesKey(set, item, respond(set, item.id, { answer: "1.005 J" }))).toBe(true);
    expect(matchesKey(set, item, respond(set, item.id, { answer: "1.2" }))).toBe(false);
    expect(matchesKey(set, item, respond(set, item.id, { answer: "2/2" }))).toBe(true);
    const mcq = { ...item, key: { answer: "A, C" } };
    expect(matchesKey(set, mcq, respond(set, item.id, { answer: "c and a" }))).toBe(true);
    expect(matchesKey(set, mcq, respond(set, item.id, { answer: "A" }))).toBe(false);
  });
});

describe("workflow", () => {
  it("two accepts with matching blind answers make an item ready to freeze", () => {
    const set = solveSet(2);
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const st = nextSteps(set, assignments, allAccept(set, assignments), []);
    expect(st.map((s) => s.state)).toEqual(["ready_to_freeze", "ready_to_freeze"]);
  });

  it("a wrong blind answer or a revise sends the item to adjudication; an eligible ruling settles it", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, "syn.q1")]),
      form(set, r2!, [respond(set, "syn.q1", { answer: "4" })]),
    ];
    const st = nextSteps(set, assignments, forms, []);
    expect(st[0]!.state).toBe("adjudication");
    expect(st[0]!.why.join(" ")).toContain("does not match the key");

    const queue = adjudicationQueue(set, four, st);
    expect(queue[0]!.candidates).not.toContain(r1);
    expect(queue[0]!.candidates).not.toContain(r2);
    expect(queue[0]!.candidates).toContain("owner");

    const ruling = (adjudicator: string): Ruling => ({
      item: "syn.q1",
      version: 1,
      itemHash: itemHash(set.items[0]!),
      adjudicator: adjudicator as Ruling["adjudicator"],
      decision: "accept",
      reason: "reviewer_error",
      evidence: { kind: "computation", detail: "KE = 0.5 * 2 * 1^2 = 1 J" },
      ruledOn: "2026-12-05",
    });
    expect(nextSteps(set, assignments, forms, [ruling(r1!)])[0]!.state).toBe("adjudication");
    const outsider = queue[0]!.candidates.find((c) => c !== "owner")!;
    expect(nextSteps(set, assignments, forms, [ruling(outsider)])[0]!.state).toBe(
      "ready_to_freeze",
    );
  });

  it("ignores responses for an older version of the item", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const forms = allAccept(set, assignments);
    const changed = {
      ...set,
      items: [{ ...set.items[0]!, version: 2, prompt: "[SYNTHETIC] changed" }],
    };
    expect(nextSteps(changed, assignments, forms, [])[0]!.state).toBe("unassigned");
  });

  it("a reviewer who recognised the item sends it to adjudication", () => {
    const set = solveSet(1);
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, "syn.q1")]),
      form(set, r2!, [respond(set, "syn.q1", { recognised: true })]),
    ];
    expect(nextSteps(set, assignments, forms, [])[0]!.state).toBe("adjudication");
  });
});

describe("agreement statistics", () => {
  it("Wilson interval matches known values", () => {
    const [lo, hi] = wilson(8, 10)!;
    expect(lo).toBeCloseTo(0.4902, 3);
    expect(hi).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toBeNull();
  });

  it("Fleiss' kappa: perfect, chance-level and a worked example", () => {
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
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const ag = agreement(set, allAccept(set, assignments));
    const decision = ag.find((a) => a.measure === "decision")!;
    expect(decision.items).toBe(4);
    expect(decision.rawAgreement).toBe(1);
  });
});

describe("audit log", () => {
  it("detects an edited, removed or reordered line", () => {
    const lines: AuditLine[] = [];
    for (const action of ["store.created", "set.saved", "assigned"])
      lines.push(nextLine(lines.at(-1) ?? null, { action, actor: "owner", at: "2026-12-04" }));
    expect(verifyChain(lines)).toEqual([]);
    expect(
      verifyChain([lines[0]!, { ...lines[1]!, actor: "reviewer:asha" }, lines[2]!]).length,
    ).toBeGreaterThan(0);
    expect(verifyChain([lines[0]!, lines[2]!]).length).toBeGreaterThan(0);
    expect(verifyChain([lines[1]!, lines[0]!, lines[2]!]).length).toBeGreaterThan(0);
  });
});

describe("store", () => {
  it("refuses a real store inside this repository but allows a synthetic one", () => {
    const repo = process.cwd();
    expect(() =>
      initStore(join(repo, "tmp-real-store-should-not-exist"), {
        synthetic: false,
        date: "2026-12-04",
      }),
    ).toThrow(/outside this repository/);
  });

  it("round-trips sets, accepts only synthetic sets in a synthetic store and refuses a broken audit log", () => {
    const dir = mkdtempSync(join(tmpdir(), "eie-review-"));
    initStore(dir, { synthetic: true, date: "2026-12-04" });
    const set = solveSet(2);
    writeSet(dir, set, "owner", "2026-12-04");
    expect(readSet(dir, set.id)).toEqual(set);
    expect(() => writeSet(dir, { ...set, synthetic: false }, "owner", "2026-12-04")).toThrow(
      /synthetic/,
    );
    expect(readAudit(dir)).toHaveLength(2);
    const log = join(dir, "audit.jsonl");
    writeFileSync(log, readFileSync(log, "utf8").replace('"set.saved"', '"set.edited"'));
    expect(() => audit(dir, { action: "x", actor: "owner", at: "2026-12-04" })).toThrow(
      /audit log is broken/,
    );
  });
});

describe("reports", () => {
  it("contain counts, states and ids but no item text, keys or answers", () => {
    const set = solveSet(3);
    const { assignments } = assign(set, four, { seed: "s", date: "2026-12-04" });
    const forms = allAccept(set, assignments);
    const json = JSON.stringify(setReport(set, assignments, forms, []));
    expect(json).not.toContain("SYNTHETIC");
    expect(json).not.toContain("KE = m v^2");
    expect(json).not.toContain('"answer"');
    const w = workload(
      [set],
      new Map([[set.id, assignments]]),
      new Map([[set.id, forms]]),
      new Map(),
    );
    expect(w.reduce((n, r) => n + r.completeAsReviewer, 0)).toBe(6);
    expect(w.every((r) => r.matchedKey === r.compared)).toBe(true);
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

  it("builds a set bound to the entry hash, and only the owner settles a disagreement", () => {
    const { set, skipped } = knowledgeSet([entry, { ...entry, id: "const.c" } as Envelope], {
      id: "kl-test",
      description: "t",
    });
    expect(skipped.map((s) => s.id)).toEqual(["const.c"]);
    expect(set.items[0]!.subject).toBe("physics");
    expect(set.items[0]!.prompt).not.toContain("reviews");
    const { assignments } = assign(set, four, { seed: "k", date: "2026-12-04" });
    const [r1, r2] = assignments.map((a) => a.reviewer);
    const forms = [
      form(set, r1!, [respond(set, entry.id)]),
      form(set, r2!, [respond(set, entry.id, { decision: "revise", reason: "units wrong" })]),
    ];
    const st = nextSteps(set, assignments, forms, []);
    expect(adjudicationQueue(set, four, st)[0]!.candidates).toEqual(["owner"]);
    const base = {
      item: entry.id,
      version: 3,
      itemHash: itemHash(set.items[0]!),
      decision: "accept" as const,
      reason: "checked",
      evidence: { kind: "source" as const, detail: "CODATA 2018 table" },
      ruledOn: "2026-12-05",
    };
    const third = four.reviewers.map((r) => r.id).find((id) => id !== r1 && id !== r2)!;
    expect(
      nextSteps(set, assignments, forms, [
        { ...base, adjudicator: third as Ruling["adjudicator"] },
      ])[0]!.state,
    ).toBe("adjudication");
    const owner: Ruling = { ...base, adjudicator: "owner" };
    expect(nextSteps(set, assignments, forms, [owner])[0]!.state).toBe("ready_to_freeze");

    const records = reviewRecords(set, forms, [owner], () => "2026-12-04");
    expect(records.map((r) => [r.reviewer, r.outcome])).toEqual([
      [r1, "accept"],
      [r2, "revise"],
      ["owner", "accept"],
    ]);
    expect(records.every((r) => r.contentHash === set.items[0]!.entryHash)).toBe(true);
  });
});
