/**
 * The review store on disk. The owner keeps it outside this repository: it
 * holds blind items, keys and returned forms, which never enter git. A store
 * inside this repository is refused unless it is synthetic (tests, dry runs).
 *
 * Layout:
 *   store.yaml                         kind, synthetic flag, creation date
 *   reviewers.yaml                     registry (the owner edits it)
 *   sets/<set>.yaml                    items, keys
 *   assignments/<set>.yaml             who reviews what
 *   outbox/<person>/<set>/             packet.md and form.yaml; key.md only
 *                                      after the person's blind part is collected
 *   inbox/<set>/*.yaml                 returned forms, placed by the owner
 *   rulings/<set>.yaml                 adjudications, entered by the owner
 *   manifests/<set>.yaml               freeze manifest the owner signs
 *   audit.jsonl                        hash-chained audit log
 *
 * Every audit line records the SHA-256 of the files that decide outcomes
 * (registry, set, assignments, rulings). A tracked file changed by hand
 * since the last line that recorded it must be recorded (`record`) before
 * the next change, so every edit appears in the log.
 */
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import type { z } from "zod";
import { nextLine, verifyChain, type AuditEvent, type AuditLine } from "./audit.ts";
import { itemHash } from "./core.ts";
import {
  assignmentFileSchema,
  formSchema,
  registrySchema,
  rulingFileSchema,
  setSchema,
  type Assignment,
  type Form,
  type Registry,
  type ReviewSet,
  type Ruling,
} from "./schema.ts";

export type StoreMeta = {
  kind: "eie-review-store";
  version: 1;
  synthetic: boolean;
  createdOn: string;
};

const SET_ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
function checkSetId(id: string): void {
  if (!SET_ID.test(id)) throw new Error(`"${id}" is not a set id`);
}

/**
 * True when `dir` is inside an EIE checkout (a directory with CLAUDE.md and
 * knowledge/reviewers.yaml above it), with or without .git, so an exported
 * copy of the repository is refused too.
 */
export function insideEieRepo(dir: string): boolean {
  let d = resolve(dir);
  for (;;) {
    if (existsSync(join(d, "knowledge", "reviewers.yaml")) && existsSync(join(d, "CLAUDE.md")))
      return true;
    const up = dirname(d);
    if (up === d) return false;
    d = up;
  }
}

export function initStore(dir: string, opts: { synthetic: boolean; date: string }): void {
  if (!opts.synthetic && insideEieRepo(dir))
    throw new Error(
      "refused: a real review store holds blind items and keys and must live outside this repository (use --synthetic for a dry run)",
    );
  if (existsSync(join(dir, "store.yaml"))) throw new Error(`${dir} already holds a review store`);
  for (const sub of ["sets", "assignments", "outbox", "inbox", "rulings", "manifests", "reports"])
    mkdirSync(join(dir, sub), { recursive: true });
  const meta: StoreMeta = {
    kind: "eie-review-store",
    version: 1,
    synthetic: opts.synthetic,
    createdOn: opts.date,
  };
  writeFileSync(join(dir, "store.yaml"), stringify(meta));
  writeFileSync(
    join(dir, "reviewers.yaml"),
    stringify({ kind: "eie-reviewer-registry", version: 1, reviewers: [] }),
  );
  writeFileSync(join(dir, "audit.jsonl"), "");
  audit(dir, {
    action: "store.created",
    actor: "owner",
    at: opts.date,
    detail: { synthetic: opts.synthetic },
  });
}

export function readMeta(dir: string): StoreMeta {
  const meta = parse(readFileSync(join(dir, "store.yaml"), "utf8")) as StoreMeta;
  if (meta?.kind !== "eie-review-store") throw new Error(`${dir} is not a review store`);
  if (!meta.synthetic && insideEieRepo(dir))
    throw new Error("refused: a real review store inside this repository");
  return meta;
}

function readYaml<S extends z.ZodType>(file: string, schema: S): z.infer<S> {
  const parsed = schema.safeParse(parse(readFileSync(file, "utf8")));
  if (!parsed.success)
    throw new Error(
      `${file}:\n` +
        parsed.error.issues
          .map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("\n"),
    );
  return parsed.data;
}

export function readRegistry(dir: string): Registry {
  return readYaml(join(dir, "reviewers.yaml"), registrySchema);
}

export function setIds(dir: string): string[] {
  return readdirSync(join(dir, "sets"))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => f.slice(0, -5))
    .sort();
}

export function readSet(dir: string, id: string): ReviewSet {
  checkSetId(id);
  const set = readYaml(join(dir, "sets", `${id}.yaml`), setSchema);
  if (set.id !== id) throw new Error(`sets/${id}.yaml holds set ${set.id}`);
  const meta = readMeta(dir);
  if (meta.synthetic && !set.synthetic)
    throw new Error("a synthetic store accepts synthetic sets only");
  return set;
}

export function writeSet(dir: string, set: ReviewSet, actor: string, date: string): void {
  const meta = readMeta(dir);
  if (meta.synthetic && !set.synthetic)
    throw new Error("a synthetic store accepts synthetic sets only");
  const parsed = setSchema.parse(set);
  checkSetId(parsed.id);
  requireRecorded(dir, parsed.id);
  // Every item hash ever saved for this set, from the audit log, so an item
  // dropped and re-added cannot come back changed at the same version.
  const seen = new Map<string, string>();
  const highest = new Map<string, number>();
  for (const l of readAudit(dir))
    if (l.action === "set.saved" && l.set === parsed.id)
      for (const [k, v] of Object.entries(l.detail ?? {}))
        if (k.startsWith("item:")) {
          const [id, ver] = k.slice(5).split("@") as [string, string];
          seen.set(`${id}@${ver}`, String(v));
          highest.set(id, Math.max(highest.get(id) ?? 0, Number(ver)));
        }
  for (const item of parsed.items) {
    const before = seen.get(`${item.id}@${item.version}`);
    if (before !== undefined && before !== itemHash(item))
      throw new Error(
        `${item.id}: content, key or solution changed but the version is still ${item.version}; a changed item needs a new version and two fresh reviews`,
      );
    if (before === undefined && item.version <= (highest.get(item.id) ?? 0))
      throw new Error(
        `${item.id}: version ${item.version} is not newer than version ${highest.get(item.id)} saved before`,
      );
  }
  writeFileSync(join(dir, "sets", `${set.id}.yaml`), stringify(parsed));
  audit(dir, {
    action: "set.saved",
    actor,
    at: date,
    set: set.id,
    detail: {
      items: set.items.length,
      ...Object.fromEntries(parsed.items.map((i) => [`item:${i.id}@${i.version}`, itemHash(i)])),
    },
  });
}

export function readAssignments(dir: string, set: string): Assignment[] {
  checkSetId(set);
  const f = join(dir, "assignments", `${set}.yaml`);
  if (!existsSync(f)) return [];
  const file = readYaml(f, assignmentFileSchema);
  if (file.set !== set) throw new Error(`assignments/${set}.yaml is for set ${file.set}`);
  return file.assignments;
}

export function writeAssignments(
  dir: string,
  set: string,
  seed: string,
  assignments: readonly Assignment[],
): void {
  checkSetId(set);
  writeFileSync(
    join(dir, "assignments", `${set}.yaml`),
    stringify(
      assignmentFileSchema.parse({ kind: "eie-review-assignments", set, seed, assignments }),
    ),
  );
}

/** Returned forms for a set. Unparseable files are reported, not dropped silently. */
export function readForms(dir: string, set: string): { forms: Form[]; problems: string[] } {
  checkSetId(set);
  const d = join(dir, "inbox", set);
  if (!existsSync(d)) return { forms: [], problems: [] };
  const forms: Form[] = [];
  const problems: string[] = [];
  for (const f of readdirSync(d)
    .filter((x) => x.endsWith(".yaml"))
    .sort()) {
    try {
      forms.push(readYaml(join(d, f), formSchema));
    } catch (e) {
      problems.push((e as Error).message);
    }
  }
  return { forms, problems };
}

export function readRulings(dir: string, set: string): Ruling[] {
  checkSetId(set);
  const f = join(dir, "rulings", `${set}.yaml`);
  if (!existsSync(f)) return [];
  const file = readYaml(f, rulingFileSchema);
  if (file.set !== set) throw new Error(`rulings/${set}.yaml is for set ${file.set}`);
  return file.rulings;
}

export function writeFile(dir: string, rel: string, text: string): void {
  const f = join(dir, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, text);
}

// ---------------------------------------------------------------------------
// Audit log and tracked files
// ---------------------------------------------------------------------------

/** Files whose content decides outcomes, relative to the store. */
export function trackedFiles(set?: string): string[] {
  return set
    ? ["reviewers.yaml", `sets/${set}.yaml`, `assignments/${set}.yaml`, `rulings/${set}.yaml`]
    : ["reviewers.yaml"];
}

export function fileHash(dir: string, rel: string): string {
  const f = join(dir, rel);
  return existsSync(f) ? createHash("sha256").update(readFileSync(f)).digest("hex") : "absent";
}

/** The last recorded hash of each tracked file ("absent" if never recorded). */
function lastRecorded(lines: readonly AuditLine[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of lines)
    for (const [k, v] of Object.entries(l.detail ?? {}))
      if (k.startsWith("sha:")) m.set(k.slice(4), String(v));
  return m;
}

/** Tracked files that changed since the audit log last recorded them. */
export function unrecorded(dir: string, set?: string): string[] {
  const last = lastRecorded(readAudit(dir));
  return trackedFiles(set).filter((rel) => fileHash(dir, rel) !== (last.get(rel) ?? "absent"));
}

/** Refuses to continue while a tracked file has an unrecorded change. */
export function requireRecorded(dir: string, set?: string): void {
  const changed = unrecorded(dir, set);
  if (changed.length)
    throw new Error(
      `changed since the audit log last recorded them: ${changed.join(", ")}. Check the change, then run \`record${set ? ` ${set}` : ""}\` to log it`,
    );
}

export function readAudit(dir: string): AuditLine[] {
  const text = readFileSync(join(dir, "audit.jsonl"), "utf8");
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as AuditLine);
}

/**
 * Appends an event, with the current hash of every tracked file for its set
 * (or the registry), to a log whose chain must be intact. The actor is
 * whoever the person running the tool says they are; the log records it,
 * it does not prove it.
 */
export function audit(dir: string, event: AuditEvent): AuditLine {
  const lines = readAudit(dir);
  const problems = verifyChain(lines);
  if (problems.length)
    throw new Error(`audit log is broken; fix it before continuing:\n${problems.join("\n")}`);
  const hashes = Object.fromEntries(
    trackedFiles(event.set).map((rel) => [`sha:${rel}`, fileHash(dir, rel)]),
  );
  const line = nextLine(lines.at(-1) ?? null, {
    ...event,
    detail: { ...(event.detail ?? {}), ...hashes },
  });
  appendFileSync(join(dir, "audit.jsonl"), JSON.stringify(line) + "\n");
  return line;
}

/** SHA-256 of a returned form as parsed, the digest `collect` logs. */
export function formDigest(form: Form): string {
  return createHash("sha256").update(stringify(form)).digest("hex");
}

/** Digests of forms the audit log records as collected for a set. */
export function collectedDigests(dir: string, set: string): Set<string> {
  return new Set(
    readAudit(dir)
      .filter((l) => l.action === "form.collected" && l.set === set)
      .map((l) => String(l.detail?.sha256)),
  );
}
