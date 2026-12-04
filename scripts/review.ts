/**
 * Review store command-line tool (docs/reviewers/INFRASTRUCTURE.md).
 *
 *   node scripts/review.ts <command> --store <dir> [options]
 *
 * The store is a private directory outside this repository (or a synthetic
 * one for dry runs). Mutating commands need `--by <owner|reviewer:id>`:
 * the person on whose behalf the step is taken, recorded in the audit log.
 * Nothing here contacts anyone: packets are written to outbox/ for the owner
 * to send, and returned forms are placed in inbox/<set>/ by the owner.
 *
 * Commands:
 *   init [--synthetic]                 create a store
 *   check                              validate everything in the store
 *   add-set <file>                     copy a set file into the store
 *   kl-set <set-id> [--source <code>]  build a Knowledge Layer review set
 *   assign <set> --seed <text>         assign two reviewers per item
 *   packets <set>                      write blind packets, key sheets, forms
 *   collect <set>                      check returned forms in inbox/<set>/
 *   status <set>                       next step for every item
 *   queue <set>                        items waiting for adjudication
 *   report [<set>]                     aggregate report (no item text)
 *   workload                           per-person workload across sets
 *   audit-verify                       verify the audit log's hash chain
 *   freeze <set>                       freeze manifest for the owner to sign
 *   kl-records <set>                   review records for the owner to commit
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import { allEntries } from "../src/server/knowledge/check.ts";
import { loadKnowledge } from "../src/server/knowledge/load.ts";
import {
  adjudicationQueue,
  assign,
  checkForm,
  itemHash,
  nextSteps,
  setHash,
} from "../src/server/review/core.ts";
import { verifyChain } from "../src/server/review/audit.ts";
import { knowledgeSet, reviewRecords } from "../src/server/review/knowledge.ts";
import { blankForm, blindPacket, keySheet } from "../src/server/review/packets.ts";
import { setReport, workload } from "../src/server/review/report.ts";
import {
  personIdSchema,
  setSchema,
  type Assignment,
  type Form,
  type Ruling,
} from "../src/server/review/schema.ts";
import {
  audit,
  initStore,
  readAssignments,
  readAudit,
  readForms,
  readMeta,
  readRegistry,
  readRulings,
  readSet,
  setIds,
  writeAssignments,
  writeFile,
  writeSet,
} from "../src/server/review/store.ts";

const argv = process.argv.slice(2);
const flags = new Map<string, string | true>();
const args: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a.startsWith("--")) {
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(a.slice(2), next);
      i++;
    } else flags.set(a.slice(2), true);
  } else args.push(a);
}
const flag = (k: string): string | undefined => {
  const v = flags.get(k);
  return typeof v === "string" ? v : undefined;
};

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

// Refusals and validation errors print their message, not a stack trace.
process.on("uncaughtException", (e) => fail(`error: ${e.message}`));

const [command, ...rest] = args;
const store = flag("store") ?? process.env.EIE_REVIEW_STORE;
const date = flag("date") ?? new Date().toISOString().slice(0, 10);
if (!command)
  fail("usage: node scripts/review.ts <command> --store <dir> (see the header of this file)");
if (!store) fail("name the store with --store <dir> or EIE_REVIEW_STORE");

function by(): string {
  const p = personIdSchema.safeParse(flag("by"));
  if (!p.success) fail("name the person this step is for with --by owner or --by reviewer:<id>");
  return p.data;
}
function setArg(): string {
  const s = rest[0];
  if (!s) fail(`${command} needs a set id`);
  return s;
}

const print = (v: unknown) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));

switch (command) {
  case "init": {
    initStore(store, { synthetic: flags.has("synthetic"), date });
    print(`created ${flags.has("synthetic") ? "synthetic " : ""}review store at ${store}`);
    break;
  }
  case "check": {
    const problems: string[] = [];
    const run = (what: string, f: () => void) => {
      try {
        f();
      } catch (e) {
        problems.push(`${what}: ${(e as Error).message}`);
      }
    };
    run("store.yaml", () => readMeta(store));
    run("reviewers.yaml", () => readRegistry(store));
    for (const id of setIds(store))
      run(`set ${id}`, () => {
        const set = readSet(store, id);
        const as = readAssignments(store, id);
        const { forms, problems: fp } = readForms(store, id);
        problems.push(...fp.map((p) => `set ${id}: ${p}`));
        for (const f of forms) {
          const { errors } = checkForm(f, set, as);
          problems.push(...errors.map((e) => `set ${id}, form of ${f.reviewer}: ${e}`));
        }
        readRulings(store, id);
      });
    run("audit.jsonl", () => {
      const p = verifyChain(readAudit(store));
      if (p.length) throw new Error(p.join("; "));
    });
    if (problems.length) fail(problems.join("\n"));
    print(`store ${store}: ${setIds(store).length} set(s), no problems`);
    break;
  }
  case "add-set": {
    const file = rest[0] ?? fail("add-set needs a set file");
    const set = setSchema.parse(parse(readFileSync(file, "utf8")));
    writeSet(store, set, by(), date);
    print(`added set ${set.id} (${set.items.length} items, ${set.setKind}, ${set.capability})`);
    break;
  }
  case "kl-set": {
    const id = setArg();
    const loaded = loadKnowledge();
    if (!loaded.ok) fail(loaded.problems.join("\n"));
    const source = flag("source");
    const { set, skipped } = knowledgeSet(allEntries(loaded.base), {
      id,
      description:
        flag("description") ?? `Knowledge Layer entries${source ? ` from ${source}` : ""}`,
      ...(source ? { sources: [source] } : {}),
    });
    writeSet(store, set, by(), date);
    print({
      set: id,
      items: set.items.length,
      skipped: skipped.filter((s) => !s.why.startsWith("source ")),
    });
    break;
  }
  case "assign": {
    const id = setArg();
    const seed =
      flag("seed") ??
      fail("assign needs --seed <text> (recorded, so the assignment can be reproduced)");
    const actor = by();
    const set = readSet(store, id);
    const registry = readRegistry(store);
    const existing = readAssignments(store, id);
    // Open load across every other set, so caps hold store-wide.
    const openLoad = new Map<string, number>();
    for (const other of setIds(store).filter((s) => s !== id)) {
      const os = readSet(store, other);
      for (const st of nextSteps(
        os,
        readAssignments(store, other),
        readForms(store, other).forms,
        readRulings(store, other),
      ))
        if (st.state === "in_review")
          for (const r of st.reviewers) openLoad.set(r, (openLoad.get(r) ?? 0) + 1);
    }
    const { assignments, unassigned } = assign(set, registry, { seed, date, existing, openLoad });
    writeAssignments(store, id, seed, assignments);
    const added = assignments.length - existing.filter((a) => assignments.includes(a)).length;
    audit(store, {
      action: "assigned",
      actor,
      at: date,
      set: id,
      detail: { assignments: assignments.length, added, unassigned: unassigned.length, seed },
    });
    print({ set: id, assignments: assignments.length, unassigned });
    break;
  }
  case "packets": {
    const id = setArg();
    const actor = by();
    const set = readSet(store, id);
    const as = readAssignments(store, id);
    const people = [...new Set(as.map((a) => `${a.reviewer}\u0000${a.role}`))];
    for (const pr of people) {
      const [person, role] = pr.split("\u0000") as [Form["reviewer"], Form["role"]];
      const ids = new Set(
        as.filter((a) => a.reviewer === person && a.role === role).map((a) => a.item),
      );
      const items = set.items.filter((i) => ids.has(i.id));
      const dir = `outbox/${person.replace(":", "_")}/${id}`;
      writeFile(store, `${dir}/packet.md`, blindPacket(set, person, items));
      writeFile(store, `${dir}/key.md`, keySheet(set, person, items));
      writeFile(store, `${dir}/form.yaml`, blankForm(set, person, role, items));
    }
    audit(store, {
      action: "packets.written",
      actor,
      at: date,
      set: id,
      detail: { people: people.length },
    });
    print(`wrote packets for ${people.length} person-role pair(s) under ${store}/outbox`);
    break;
  }
  case "collect": {
    const id = setArg();
    const actor = by();
    const set = readSet(store, id);
    const as = readAssignments(store, id);
    const { forms, problems } = readForms(store, id);
    const logged = new Set(
      readAudit(store)
        .filter((l) => l.action === "form.collected" && l.set === id)
        .map((l) => String(l.detail?.sha256)),
    );
    const out: {
      reviewer: string;
      role: string;
      responses: number;
      errors: string[];
      warnings: string[];
    }[] = [];
    for (const f of forms) {
      const { errors, warnings } = checkForm(f, set, as);
      out.push({
        reviewer: f.reviewer,
        role: f.role,
        responses: f.responses.length,
        errors,
        warnings,
      });
      const sha256 = createHash("sha256").update(stringify(f)).digest("hex");
      if (!errors.length && !logged.has(sha256))
        audit(store, {
          action: "form.collected",
          actor,
          at: date,
          set: id,
          detail: {
            reviewer: f.reviewer,
            role: f.role,
            responses: f.responses.length,
            sha256,
          },
        });
    }
    print({ set: id, forms: out, unreadable: problems });
    if (problems.length || out.some((o) => o.errors.length)) process.exitCode = 1;
    break;
  }
  case "status": {
    const id = setArg();
    const set = readSet(store, id);
    print(nextSteps(set, readAssignments(store, id), validForms(id), readRulings(store, id)));
    break;
  }
  case "queue": {
    const id = setArg();
    const set = readSet(store, id);
    const st = nextSteps(set, readAssignments(store, id), validForms(id), readRulings(store, id));
    print(adjudicationQueue(set, readRegistry(store), st));
    break;
  }
  case "report": {
    const ids = rest[0] ? [rest[0]] : setIds(store);
    const reports = ids.map((id) =>
      setReport(
        readSet(store, id),
        readAssignments(store, id),
        validForms(id),
        readRulings(store, id),
      ),
    );
    for (const r of reports)
      writeFile(store, `reports/${r.set}.json`, JSON.stringify(r, null, 2) + "\n");
    print(reports);
    break;
  }
  case "workload": {
    const ids = setIds(store);
    const sets = ids.map((id) => readSet(store, id));
    const amap = new Map<string, Assignment[]>(ids.map((id) => [id, readAssignments(store, id)]));
    const fmap = new Map<string, Form[]>(ids.map((id) => [id, validForms(id)]));
    const rmap = new Map<string, Ruling[]>(ids.map((id) => [id, readRulings(store, id)]));
    print(workload(sets, amap, fmap, rmap));
    break;
  }
  case "audit-verify": {
    const lines = readAudit(store);
    const p = verifyChain(lines);
    if (p.length) fail(p.join("\n"));
    print(`audit log intact: ${lines.length} line(s), head ${lines.at(-1)?.hash ?? "(empty)"}`);
    break;
  }
  case "freeze": {
    const id = setArg();
    const actor = by();
    if (actor !== "owner") fail("only the owner freezes a set");
    const set = readSet(store, id);
    const st = nextSteps(set, readAssignments(store, id), validForms(id), readRulings(store, id));
    const ready = new Set(st.filter((s) => s.state === "ready_to_freeze").map((s) => s.item));
    const frozen = { ...set, items: set.items.filter((i) => ready.has(i.id)) };
    if (frozen.items.length === 0) fail(`no item of ${id} is ready to freeze`);
    const manifest = {
      kind: "eie-review-freeze",
      set: id,
      capability: set.capability,
      synthetic: set.synthetic,
      frozenOn: date,
      items: frozen.items.map((i) => ({ id: i.id, version: i.version, itemHash: itemHash(i) })),
      excluded: st.filter((s) => !ready.has(s.item)).map((s) => ({ id: s.item, state: s.state })),
      frozenSetHash: setHash(frozen),
      signedBy: null,
      note: "The owner signs this manifest outside the tool. Run the engine once on the frozen set, after signing.",
    };
    writeFile(store, `manifests/${id}.yaml`, stringify(manifest));
    audit(store, {
      action: "set.frozen",
      actor,
      at: date,
      set: id,
      detail: {
        items: frozen.items.length,
        excluded: manifest.excluded.length,
        frozenSetHash: manifest.frozenSetHash,
      },
    });
    print({
      set: id,
      frozen: frozen.items.length,
      excluded: manifest.excluded.length,
      frozenSetHash: manifest.frozenSetHash,
    });
    break;
  }
  case "kl-records": {
    const id = setArg();
    const set = readSet(store, id);
    const forms = validForms(id);
    const dates = new Map(forms.map((f) => [f.reviewer, f.submittedOn ?? date]));
    const records = reviewRecords(set, forms, readRulings(store, id), (r) => dates.get(r) ?? date);
    print(
      "# For the owner to check and add to each entry's reviews list. Agents never commit these.\n" +
        stringify(records),
    );
    break;
  }
  default:
    fail(`unknown command ${command}`);
}

/** Forms that pass checkForm; others are reported by `collect` and ignored. */
function validForms(id: string): Form[] {
  const set = readSet(store!, id);
  const as = readAssignments(store!, id);
  return readForms(store!, id).forms.filter((f) => checkForm(f, set, as).errors.length === 0);
}
