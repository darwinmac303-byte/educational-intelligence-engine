/**
 * Review store command-line tool (docs/reviewers/INFRASTRUCTURE.md).
 *
 *   node scripts/review.ts <command> --store <dir> [options]
 *
 * The store is a private directory outside this repository (or a synthetic
 * one for dry runs). Commands that change the store take
 * `--by <owner|reviewer:id>`: the person the step is done for. The audit log
 * records what the person running the tool declares; it does not prove it.
 * Nothing here contacts anyone: packets are written to outbox/ for the owner
 * to send, and returned forms are placed in inbox/<set>/ by the owner.
 *
 * Run by an AI agent (CLAUDECODE or AI_AGENT set), only read-only commands
 * work on a real store; everything works on a synthetic store. This is a
 * guard against mistakes, not a security boundary: the boundary is that the
 * owner keeps the real store where agents cannot reach it.
 *
 * Commands:
 *   init [--synthetic]                 create a store
 *   check                              validate everything in the store
 *   record [<set>]                     log hand edits of the registry, a set's
 *                                      assignments or rulings in the audit log
 *   add-set <file>                     copy a set file into the store
 *   kl-set <set-id> [--source <code>]  build a Knowledge Layer review set
 *   assign <set> --seed <text>         assign two reviewers per item
 *   packets <set>                      write blind packets and blank forms
 *   keys <set>                         write key sheets for people whose
 *                                      blind part has been collected
 *   collect <set>                      check returned forms in inbox/<set>/
 *   status <set>                       next step for every item
 *   queue <set>                        items waiting for adjudication
 *   report [<set>]                     aggregate report (no item text)
 *   workload                           per-person workload across sets
 *   audit-verify                       verify the audit log's hash chain
 *   freeze <set>                       freeze manifest for the owner to sign
 *   kl-records <set>                   review records for the owner to commit
 */
import { readFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import { allEntries } from "../src/server/knowledge/check.ts";
import { knowledgeContext, loadKnowledge } from "../src/server/knowledge/load.ts";
import { verifyChain } from "../src/server/review/audit.ts";
import {
  adjudicationQueue,
  assign,
  blindDone,
  checkForm,
  itemHash,
  nextSteps,
  openLoad,
  responsesFor,
  setHash,
} from "../src/server/review/core.ts";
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
  collectedDigests,
  formDigest,
  requireRecorded,
  setIds,
  unrecorded,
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
const storeArg = flag("store") ?? process.env.EIE_REVIEW_STORE;
const date = flag("date") ?? new Date().toISOString().slice(0, 10);
if (!command)
  fail("usage: node scripts/review.ts <command> --store <dir> (see the header of this file)");
if (!storeArg) fail("name the store with --store <dir> or EIE_REVIEW_STORE");
const store: string = storeArg;

// Commands that change no decision-relevant file (report writes only its aggregate JSON).
const READ_ONLY = new Set(["check", "status", "queue", "report", "workload", "audit-verify"]);
const agent = !!(process.env.CLAUDECODE || process.env.AI_AGENT);
if (agent && !READ_ONLY.has(command)) {
  const synthetic = command === "init" ? flags.has("synthetic") : readMeta(store).synthetic;
  if (!synthetic)
    fail(
      `refused: \`${command}\` changes or reveals a real review store, and this is running under an AI agent. ` +
        "Only the owner runs it on a real store.",
    );
}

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

/** Forms that pass checkForm; others are reported by `collect` and ignored. */
/**
 * Forms that count: collected (their exact digest is in the audit log) and
 * passing checkForm. A form placed in the inbox but not collected, or
 * edited after collection, does not count until `collect` logs it.
 */
function validForms(id: string): Form[] {
  const set = readSet(store, id);
  const as = readAssignments(store, id);
  const collected = collectedDigests(store, id);
  return readForms(store, id).forms.filter(
    (f) => collected.has(formDigest(f)) && checkForm(f, set, as).errors.length === 0,
  );
}

/** Every parsed form, collected or not: used only to keep responders from adjudicating. */
function allForms(id: string): Form[] {
  return readForms(store, id).forms;
}

function warnUnrecorded(id?: string): void {
  const changed = unrecorded(store, id);
  if (changed.length)
    console.error(`warning: changed since last recorded in the audit log: ${changed.join(", ")}`);
}

switch (command) {
  case "init": {
    initStore(store, { synthetic: flags.has("synthetic"), date });
    print(`created ${flags.has("synthetic") ? "synthetic " : ""}review store at ${store}`);
    break;
  }
  case "check": {
    const problems: string[] = [];
    const warnings: string[] = [];
    const run = (what: string, f: () => void) => {
      try {
        f();
      } catch (e) {
        problems.push(`${what}: ${(e as Error).message}`);
      }
    };
    run("store.yaml", () => readMeta(store));
    run("reviewers.yaml", () => readRegistry(store));
    run("audit.jsonl", () => {
      const p = verifyChain(readAudit(store));
      if (p.length) throw new Error(p.join("; "));
    });
    warnings.push(...unrecorded(store).map((f) => `${f} changed since last recorded`));
    for (const id of setIds(store))
      run(`set ${id}`, () => {
        const set = readSet(store, id);
        const registry = readRegistry(store);
        const as = readAssignments(store, id);
        const { forms, problems: fp } = readForms(store, id);
        problems.push(...fp.map((p) => `set ${id}: ${p}`));
        const collected = collectedDigests(store, id);
        for (const f of forms) {
          if (!collected.has(formDigest(f)))
            warnings.push(
              `set ${id}, form of ${f.reviewer}: not collected (or changed since); it does not count until \`collect\``,
            );
          const { errors, warnings: w } = checkForm(f, set, as, registry);
          problems.push(...errors.map((e) => `set ${id}, form of ${f.reviewer}: ${e}`));
          warnings.push(...w.map((e) => `set ${id}, form of ${f.reviewer}: ${e}`));
        }
        for (const st of nextSteps(
          set,
          registry,
          as,
          validForms(id),
          readRulings(store, id),
          allForms(id),
        ))
          for (const w of st.why.filter(
            (x) => x.includes("no longer eligible") || x.includes("conflict"),
          ))
            warnings.push(`set ${id}, ${st.item}: ${w}`);
        warnings.push(
          ...unrecorded(store, id)
            .filter((f) => f !== "reviewers.yaml")
            .map((f) => `${f} changed since last recorded`),
        );
      });
    for (const w of warnings) console.error(`warning: ${w}`);
    if (problems.length) fail(problems.join("\n"));
    print(
      `store ${store}: ${setIds(store).length} set(s), no problems, ${warnings.length} warning(s)`,
    );
    break;
  }
  case "record": {
    const id = rest[0];
    const actor = by();
    if (id) readSet(store, id);
    readRegistry(store);
    const changed = unrecorded(store, id);
    if (id && changed.includes(`sets/${id}.yaml`))
      fail(
        `sets/${id}.yaml was edited by hand. Sets change only through add-set, which refuses a changed item without a new version (checked against every version ever saved); restore the file or re-add it with add-set.`,
      );
    audit(store, {
      action: "files.recorded",
      actor,
      at: date,
      ...(id ? { set: id } : {}),
      detail: { changed: changed.join(",") || "none" },
    });
    print(`recorded ${changed.length ? changed.join(", ") : "no changes"}`);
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
    requireRecorded(store, id);
    const set = readSet(store, id);
    const registry = readRegistry(store);
    const existing = readAssignments(store, id);
    const others = setIds(store)
      .filter((s) => s !== id)
      .map((s) => ({
        set: readSet(store, s),
        assignments: readAssignments(store, s),
        forms: validForms(s),
      }));
    const result = assign(set, registry, {
      seed,
      date,
      existing,
      openLoad: openLoad(others, registry),
      forms: validForms(id),
    });
    writeAssignments(store, id, seed, result.assignments);
    const added = result.assignments.filter(
      (a) =>
        !existing.some(
          (e) => e.item === a.item && e.reviewer === a.reviewer && e.itemHash === a.itemHash,
        ),
    ).length;
    audit(store, {
      action: "assigned",
      actor,
      at: date,
      set: id,
      detail: {
        assignments: result.assignments.length,
        added,
        dropped: result.dropped.length,
        unassigned: result.unassigned.length,
        seed,
      },
    });
    print({
      set: id,
      assignments: result.assignments.length,
      added,
      dropped: result.dropped,
      unassigned: result.unassigned,
    });
    break;
  }
  case "packets": {
    const id = setArg();
    const actor = by();
    requireRecorded(store, id);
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
      writeFile(store, `${dir}/form.yaml`, blankForm(set, person, role, items));
    }
    audit(store, {
      action: "packets.written",
      actor,
      at: date,
      set: id,
      detail: { people: people.length },
    });
    print(
      `wrote blind packets and forms for ${people.length} person-role pair(s) under ${store}/outbox`,
    );
    break;
  }
  case "keys": {
    const id = setArg();
    const actor = by();
    requireRecorded(store, id);
    const set = readSet(store, id);
    const as = readAssignments(store, id);
    const forms = validForms(id);
    const ready: string[] = [];
    const waiting: string[] = [];
    for (const person of [
      ...new Set(as.filter((a) => a.role === "reviewer").map((a) => a.reviewer)),
    ]) {
      const items = set.items.filter((i) =>
        as.some((a) => a.item === i.id && a.reviewer === person && a.role === "reviewer"),
      );
      const blindIn = items.every((item) =>
        responsesFor(item, forms, "reviewer", set).some(
          ({ by: who, r }) => who === person && blindDone(set, r),
        ),
      );
      if (!blindIn) {
        waiting.push(person);
        continue;
      }
      writeFile(
        store,
        `outbox/${person.replace(":", "_")}/${id}/key.md`,
        keySheet(set, person, items),
      );
      ready.push(person);
    }
    audit(store, {
      action: "keys.written",
      actor,
      at: date,
      set: id,
      detail: { people: ready.length, waiting: waiting.length },
    });
    print({ set: id, keySheetsWritten: ready, waitingForBlindPart: waiting });
    break;
  }
  case "collect": {
    const id = setArg();
    const actor = by();
    requireRecorded(store, id);
    const set = readSet(store, id);
    const registry = readRegistry(store);
    const as = readAssignments(store, id);
    const { forms, problems } = readForms(store, id);
    const logged = collectedDigests(store, id);
    const sameDay = new Map<string, number>();
    for (const f of forms) {
      const k = `${f.reviewer} ${f.role} ${f.submittedOn}`;
      sameDay.set(k, (sameDay.get(k) ?? 0) + 1);
    }
    const out: {
      reviewer: string;
      role: string;
      submittedOn: string | null;
      responses: number;
      errors: string[];
      warnings: string[];
    }[] = [];
    for (const f of forms) {
      const { errors, warnings } = checkForm(f, set, as, registry);
      if (
        !logged.has(formDigest(f)) &&
        (sameDay.get(`${f.reviewer} ${f.role} ${f.submittedOn}`) ?? 0) > 1
      )
        errors.push(
          "another form from this person and role carries the same submission date; the order would be ambiguous, so this one is refused (give it a later date)",
        );
      out.push({
        reviewer: f.reviewer,
        role: f.role,
        submittedOn: f.submittedOn,
        responses: f.responses.length,
        errors,
        warnings,
      });
      const digest = formDigest(f);
      if (!errors.length && !logged.has(digest))
        audit(store, {
          action: "form.collected",
          actor,
          at: date,
          set: id,
          detail: {
            reviewer: f.reviewer,
            role: f.role,
            responses: f.responses.length,
            sha256: digest,
          },
        });
    }
    print({ set: id, forms: out, unreadable: problems });
    if (problems.length || out.some((o) => o.errors.length)) process.exitCode = 1;
    break;
  }
  case "status": {
    const id = setArg();
    warnUnrecorded(id);
    const set = readSet(store, id);
    print(
      nextSteps(
        set,
        readRegistry(store),
        readAssignments(store, id),
        validForms(id),
        readRulings(store, id),
        allForms(id),
      ),
    );
    break;
  }
  case "queue": {
    const id = setArg();
    warnUnrecorded(id);
    const set = readSet(store, id);
    const registry = readRegistry(store);
    const st = nextSteps(
      set,
      registry,
      readAssignments(store, id),
      validForms(id),
      readRulings(store, id),
      allForms(id),
    );
    print(adjudicationQueue(set, registry, st));
    break;
  }
  case "report": {
    const ids = rest[0] ? [rest[0]] : setIds(store);
    const registry = readRegistry(store);
    const reports = ids.map((id) => {
      warnUnrecorded(id);
      return setReport(
        readSet(store, id),
        registry,
        readAssignments(store, id),
        validForms(id),
        readRulings(store, id),
        allForms(id),
      );
    });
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
    warnUnrecorded();
    break;
  }
  case "freeze": {
    const id = setArg();
    const actor = by();
    if (actor !== "owner") fail("only the owner freezes a set");
    requireRecorded(store, id);
    const set = readSet(store, id);
    const st = nextSteps(
      set,
      readRegistry(store),
      readAssignments(store, id),
      validForms(id),
      readRulings(store, id),
      allForms(id),
    );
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
    requireRecorded(store, id);
    const set = readSet(store, id);
    const forms = validForms(id);
    const dates = new Map(forms.map((f) => [f.reviewer, f.submittedOn ?? date]));
    const records = reviewRecords(
      set,
      readRegistry(store),
      readAssignments(store, id),
      forms,
      readRulings(store, id),
      (r) => dates.get(r) ?? date,
      allForms(id),
    );
    // Knowledge Layer records count only from people in knowledge/reviewers.yaml (or the owner).
    const known = knowledgeContext().reviewers;
    const unknown = [...new Set(records.map((r) => r.reviewer))].filter(
      (r) => r !== "owner" && !known.has(r),
    );
    if (unknown.length)
      console.error(
        `warning: not in knowledge/reviewers.yaml, so data:validate will refuse their records: ${unknown.join(", ")}`,
      );
    print(
      "# For the owner to check and add to each entry's reviews list. Agents never commit these.\n" +
        stringify(records),
    );
    break;
  }
  default:
    fail(`unknown command ${command}`);
}
