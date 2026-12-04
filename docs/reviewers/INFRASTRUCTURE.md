# Review infrastructure (internal, non-production)

**Status: Implemented and tested on synthetic data only (2026-12-04).** No
reviewer is appointed, no real item has been reviewed, and nothing here is
evidence that any educational gate is met. Building the tooling does not
validate the engine; only appointed people reviewing frozen sets can.

This is the tooling for the workflow in `README.md` §3–§7: reviewer
registry, blind-set assignment and packets, response collection,
inter-reviewer agreement, adjudication, freezing, reports, audit log and
workload. It is files and a command-line tool. It runs on the owner's
machine, needs no hosted service, contacts nobody and costs nothing.

## 1. Where things live

| What | Where | In git? |
|---|---|---|
| Code: schemas, assignment, checks, agreement, audit, packets, reports | `src/server/review/` | Yes |
| Command-line tool | `scripts/review.ts` (`npm run review -- <command>`) | Yes |
| Tests (synthetic items only) | `src/server/review/review.test.ts` | Yes |
| The **review store**: registry, sets with keys, assignments, packets, returned forms, rulings, manifests, audit log | A private directory the owner chooses, **outside this repository** | **No** |

The tool refuses to create or open a real store inside this repository. A
store made with `--synthetic` may live anywhere (tests, dry runs) and
accepts only sets marked `synthetic: true`, whose items must start with
`[SYNTHETIC`.

Store layout:

```
store.yaml                 kind, synthetic flag, creation date
reviewers.yaml             registry (the owner edits it)
sets/<set>.yaml            items, keys, solutions
assignments/<set>.yaml     who reviews what, with the seed
outbox/<person>/<set>/     packet.md, key.md, form.yaml (the owner sends them)
inbox/<set>/*.yaml         returned forms (the owner places them)
rulings/<set>.yaml         adjudications (the owner enters them)
manifests/<set>.yaml       freeze manifest for the owner to sign
reports/<set>.json         aggregate reports
audit.jsonl                hash-chained audit log
```

## 2. Rules the code enforces

- **People only.** Reviewer ids are pseudonymous (`reviewer:<slug>`). Ids
  containing agent, claude, bot, ai, llm, gpt, model, auto, engine or eie
  are refused, so an agent's output cannot be recorded as a review. Every
  registry entry needs `appointedBy: owner`, an appointment date and the
  path and SHA-256 of the signed agreement (the file stays in the store).
  The tool never adds anyone to the registry; the owner does.
- **Two independent reviewers per item version.** Never the item's author,
  never a reviewer who declared a conflict with the author or with the
  other reviewer, never a paused, removed or uncalibrated reviewer, only
  matching subject and track, and never above the reviewer's open-item cap
  (default 40, counted across sets).
- **Deterministic assignment.** The same set, registry and seed give the
  same assignment; the seed is recorded. Existing assignments for an
  unchanged item are kept.
- **Blind first.** The packet has the questions only: no key, solution,
  author, difficulty or engine output (tested). The key sheet is separate.
- **Version binding.** Every assignment, response and ruling carries the
  item's version and SHA-256. A changed item invalidates earlier responses;
  it needs two fresh reviews.
- **Complete reviews only.** A review counts when the blind part (answer or
  labels), every checklist answer and a decision are present. An accept
  needs every checklist answer true; revise and reject need a reason. A form
  counts only with the three declarations (no AI tools, worked alone, no
  conflict) set true and a submission date.
- **Disagreement goes to adjudication.** An item is ready to freeze only if
  both reviewers accept, both blind answers match the key (solve and label
  sets) and neither recognised the item. Otherwise it waits for a ruling
  by someone who neither reviewed nor wrote it, with evidence that is a
  computation or a cited source. For Knowledge Layer entries only the
  owner's ruling counts (as `src/server/knowledge/check.ts` requires).
- **Freezing is the owner's.** `freeze` writes a manifest of the items
  ready to freeze with their hashes and the frozen set's SHA-256, lists the
  excluded items, and leaves `signedBy: null` for the owner. The engine is
  run once on a frozen set, after signing.
- **Reports hold no content.** Reports and workload tables contain ids,
  counts, states, agreement and reasons only; never item text, keys or
  answers (tested).
- **Tamper-evident audit log.** Every step appends a line carrying the
  SHA-256 of the previous line; an edited, removed or reordered line breaks
  the chain, and the tool refuses to continue until it is fixed. It is
  tamper-evident, not tamper-proof: the owner can rewrite the whole tail,
  which committing the head hash somewhere public would catch.

## 3. Commands

All take `--store <dir>` (or `EIE_REVIEW_STORE`) and optional `--date`.
Commands that change the store take `--by <owner|reviewer:id>`: the
person the step is done for, recorded in the audit log.

| Command | Does |
|---|---|
| `init [--synthetic]` | Create a store |
| `check` | Validate the registry, sets, assignments, forms, rulings and audit chain |
| `add-set <file>` | Validate a set file and copy it into the store |
| `kl-set <set-id> [--source <code>]` | Build a Knowledge Layer set from `knowledge/`, each item bound to the entry's version and content hash |
| `assign <set> --seed <text>` | Assign two reviewers per item |
| `packets <set>` | Write blind packets, key sheets and blank forms to `outbox/` |
| `collect <set>` | Check returned forms in `inbox/<set>/`, log accepted ones once |
| `status <set>` | Next step for every item |
| `queue <set>` | Items awaiting adjudication and who may adjudicate each |
| `report [<set>]` | Aggregate report per set (also written to `reports/`) |
| `workload` | Per-person assigned, complete, open, adjudications, minutes, blind matches |
| `audit-verify` | Verify the audit log |
| `freeze <set>` | Freeze manifest (owner only) |
| `kl-records <set>` | Review records for Knowledge Layer entries, for the owner to check and commit |

## 4. Agreement statistics

Each item has two reviewers, but pairs differ between items, so agreement
beyond chance is **Fleiss' kappa** with two ratings per item. Raw agreement
carries a **Wilson 95 % interval**. They are reported per measure: the
decision, whether the blind answer matches the key (solve and label sets),
each label field, and each checklist item. Agreement describes reviewer
consistency, not the engine's accuracy; a gate is measured by running the
frozen engine on the frozen set (`README.md` §5, `PHASE1_CLOSURE.md`).

## 5. What it does not do

- It does not appoint, contact or pay anyone, and sends nothing. The owner
  sends packets and places returned forms.
- It does not run the engine or touch any blind or held-out set already in
  `eval/engine/`.
- It does not commit review records. `kl-records` prints them; the owner
  commits them (agents are refused by `scripts/guardrails/knowledge-reviews.mjs`).
- It does not make any set count toward a release gate. That needs the
  owner's signed freeze manifest and a single engine run.
