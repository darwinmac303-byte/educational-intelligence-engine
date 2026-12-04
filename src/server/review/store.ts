/**
 * The review store on disk. The owner keeps it outside this repository: it
 * holds blind items, keys and returned forms, which never enter git. A store
 * inside this repository is refused unless it is synthetic (tests, dry runs).
 *
 * Layout:
 *   store.yaml                      kind, synthetic flag, creation date
 *   reviewers.yaml                  registry (owner-maintained)
 *   sets/<set>.yaml                 items, keys
 *   assignments/<set>.yaml          who reviews what
 *   outbox/<person>/<set>/          packet.md, key.md, form.yaml to send
 *   inbox/<set>/<person>.<role>.yaml   returned forms, placed by the owner
 *   rulings/<set>.yaml              adjudications, entered by the owner
 *   manifests/<set>.yaml            freeze manifest the owner signs
 *   audit.jsonl                     hash-chained audit log
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import type { z } from "zod";
import { nextLine, verifyChain, type AuditEvent, type AuditLine } from "./audit.ts";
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

/** True when `dir` is inside this EIE repository's working tree. */
export function insideEieRepo(dir: string): boolean {
  let d = resolve(dir);
  for (;;) {
    if (
      existsSync(join(d, ".git")) &&
      existsSync(join(d, "knowledge", "reviewers.yaml")) &&
      existsSync(join(d, "CLAUDE.md"))
    )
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
  writeFileSync(join(dir, "sets", `${set.id}.yaml`), stringify(parsed));
  audit(dir, {
    action: "set.saved",
    actor,
    at: date,
    set: set.id,
    detail: { items: set.items.length },
  });
}

export function readAssignments(dir: string, set: string): Assignment[] {
  const f = join(dir, "assignments", `${set}.yaml`);
  return existsSync(f) ? readYaml(f, assignmentFileSchema).assignments : [];
}

export function writeAssignments(
  dir: string,
  set: string,
  seed: string,
  assignments: readonly Assignment[],
): void {
  writeFileSync(
    join(dir, "assignments", `${set}.yaml`),
    stringify(
      assignmentFileSchema.parse({ kind: "eie-review-assignments", set, seed, assignments }),
    ),
  );
}

/** Returned forms for a set, with the file each came from. Unparseable files are reported, not dropped silently. */
export function readForms(dir: string, set: string): { forms: Form[]; problems: string[] } {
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
  const f = join(dir, "rulings", `${set}.yaml`);
  return existsSync(f) ? readYaml(f, rulingFileSchema).rulings : [];
}

export function writeFile(dir: string, rel: string, text: string): void {
  const f = join(dir, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, text);
}

export function readAudit(dir: string): AuditLine[] {
  const text = readFileSync(join(dir, "audit.jsonl"), "utf8");
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as AuditLine);
}

export function audit(dir: string, event: AuditEvent): AuditLine {
  const lines = readAudit(dir);
  const problems = verifyChain(lines);
  if (problems.length)
    throw new Error(`audit log is broken; fix it before continuing:\n${problems.join("\n")}`);
  const line = nextLine(lines.at(-1) ?? null, event);
  appendFileSync(join(dir, "audit.jsonl"), JSON.stringify(line) + "\n");
  return line;
}
