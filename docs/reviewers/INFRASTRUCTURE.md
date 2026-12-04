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

## 2. Rules the code enforces, and what it cannot enforce

**What protects the process.** The real control is that **only the owner
edits the registry and the store, and the store lives where agents cannot
reach it** (outside this repository, on the owner's machine). The code
checks everything that is in the store, but anyone who can write the store
can write anything into it, so the checks below are checks of the owner's
records, not a barrier against someone with write access. Two guards catch
mistakes: the tool refuses to create or open a real store inside an EIE
checkout, and run by an AI agent (`CLAUDECODE` or `AI_AGENT` set) it runs
only read-only commands on a real store. Neither is a security boundary.

Within that, the code applies these rules:

- **People only, appointed by the owner.** Reviewer ids are pseudonymous
  (`reviewer:<slug>`). Ids with obvious agent or model words (agent,
  claude, bot, ai, llm, gpt, model, auto, engine, eie) are refused; that is
  a typing guard, not a control, since any other name can be typed. Each
  registry entry carries `appointedBy: owner`, an appointment date and the
  path and SHA-256 of the signed agreement (the file stays in the store).
  The tool never adds anyone to the registry; the owner does.
- **Two independent reviewers per item version, checked every time.** Never
  the item's author (an `owner:<name>` author is the owner), never a reviewer
  who declared a conflict with the author or with the other reviewer, never
  a paused, removed or uncalibrated reviewer, only matching subject and
  track. This is checked against the registry as it is now whenever status
  is computed, so a reviewer removed after assignment stops counting, and an
  assignment that names the author never counts.
- **Workload caps.** Never above a reviewer's open-item cap (default 40),
  counting open items in every set and assignments kept from earlier runs.
- **Deterministic assignment.** The same set, registry and seed give the
  same assignment; the seed is recorded. Assignments for an unchanged item
  are kept while the reviewer is still eligible.
- **Blind first.** The packet has the questions only: no key, solution,
  author, difficulty or engine output (tested). `packets` writes the packet
  and a blank form; `keys` writes a reviewer's key sheet only after their
  blind part has been collected. The form binds each item by a hash of what
  the reviewer is shown, never by a hash that covers the key, so the key
  cannot be recovered from the form by trying candidates.
- **One response per person.** A reviewer may return the blind part first
  and the checklist later. The blind part counts from their earliest form
  that has it; the checklist and decision from the latest. A blind answer
  changed in a later form sends the item to adjudication.
- **Version binding.** Assignments and rulings carry the item's version and
  full SHA-256; responses carry the version and the shown hash. A set
  changes only through `add-set`, which refuses an item whose content, key
  or solution differs from any earlier save of the same version (the audit
  log records every saved item hash), even after the item was dropped; a new version invalidates
  earlier responses and needs two fresh reviews. A hand edit of a set file
  cannot be recorded.
- **Only collected forms count.** A form counts only once `collect` has
  checked it and logged its exact SHA-256. A form placed in the inbox but
  not collected, or edited after collection, does not count until it is
  collected again; `check` lists such forms. Two forms from one person and
  role with the same submission date are refused, because their order would
  be ambiguous.
- **Complete reviews only.** A review counts when the blind part (answer or
  labels), every checklist answer and a decision are present. An accept
  needs every checklist answer true; revise and reject need a reason. A form
  counts only with the three declarations (no AI tools, worked alone, no
  conflict) set true and a submission date.
- **Strict key matching.** A blind answer matches the key only when it is
  clearly the same: the same number within the tolerance with exactly the
  same unit text, the same set of option letters, or the same text.
  Anything else ("2" for "2√3", "2 cm" for "2 m") goes to adjudication.
- **Disagreement goes to adjudication.** An item is ready to freeze only if
  both reviewers accept, both blind answers match the key, neither
  recognised the item and neither changed a blind answer. Otherwise it
  waits for a ruling by an eligible adjudicator in the registry (role,
  subject, track, status, conflicts) who was never assigned to it, never
  returned a response for it and did not write it, or
  by the owner, with evidence that is a computation or a cited source and a
  reason from a fixed list. Valid rulings that disagree settle nothing. For
  Knowledge Layer entries only the owner's ruling counts (as
  `src/server/knowledge/check.ts` requires), and never on an entry the
  owner wrote.
- **Freezing is recorded as the owner's.** `freeze` needs `--by owner`,
  writes a manifest of the items ready to freeze with their hashes and the
  frozen set's SHA-256, lists the excluded items, and leaves
  `signedBy: null` for the owner's signature. The engine is run once on a
  frozen set, after signing.
- **Reports hold no content.** Reports and workload tables contain ids,
  counts, states, agreement, decisions and fixed ruling codes only; never
  item text, keys, answers, notes or ruling evidence (tested).
- **Tamper-evident audit log.** Every step appends a line carrying the
  SHA-256 of the previous line and of the files that decide outcomes (the
  registry, and for a set its items, assignments and rulings). An edited,
  removed or reordered line breaks the chain, and a tracked file edited by
  hand must be recorded (`record`) before the next change, so every edit
  shows in the log. The actor on each line is who the person running the
  tool says they are; the log records it, it does not prove it. It is
  tamper-evident, not tamper-proof: the owner can rewrite the whole log,
  which committing the head hash somewhere public would catch.

## 3. Commands

All take `--store <dir>` (or `EIE_REVIEW_STORE`) and optional `--date`.
Commands that change the store take `--by <owner|reviewer:id>`: the
person the step is done for, recorded in the audit log.

| Command | Does |
|---|---|
| `init [--synthetic]` | Create a store |
| `check` | Validate the registry, sets, assignments, forms, rulings and audit chain; warn about unrecorded edits and reviewers who no longer count |
| `record [<set>]` | Log hand edits of the registry, or of a set's assignments or rulings |
| `add-set <file>` | Validate a set file and copy it into the store |
| `kl-set <set-id> [--source <code>]` | Build a Knowledge Layer set from `knowledge/`, each item bound to the entry's version and content hash |
| `assign <set> --seed <text>` | Assign two reviewers per item |
| `packets <set>` | Write blind packets and blank forms to `outbox/` |
| `keys <set>` | Write key sheets for reviewers whose blind part has been collected |
| `collect <set>` | Check returned forms in `inbox/<set>/`, log accepted ones once |
| `status <set>` | Next step for every item |
| `queue <set>` | Items awaiting adjudication and who may adjudicate each |
| `report [<set>]` | Aggregate report per set (also written to `reports/`) |
| `workload` | Per-person assigned, complete, open, adjudications, minutes, blind matches |
| `audit-verify` | Verify the audit log |
| `freeze <set>` | Freeze manifest (owner only) |
| `kl-records <set>` | Review records for Knowledge Layer entries, for the owner to check and commit; warns about reviewers missing from `knowledge/reviewers.yaml` |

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
