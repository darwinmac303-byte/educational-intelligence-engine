# EIE-Bench review workflow

Status: **Tools implemented and tested on synthetic items.** The review half
runs for real only in 0.5-C, after the owner approves it. In 0.5-B it runs once
as a **dry run on synthetic items**, with the owner playing every role (B10).
No reviewers are recruited in 0.5-B.

Decision B12 adopts this workflow for **EIE-Bench only**: two independent
blind reviewers and an independent adjudicator. The app's content pipeline
(`docs/CONTENT_PIPELINE.md`) is unchanged.

## 1. Roles

| Role | Who | Never |
|---|---|---|
| Author | Writes the item | Reviews or adjudicates their own item |
| Reviewer (2 per item version) | Qualified for the item's track and subject | Sees the key before answering; reviews the same version twice |
| Adjudicator (at most 1 per version) | Neither the author nor a reviewer of that item | Adjudicates an item they reviewed |
| Owner | Runs the tools, signs the freeze manifest | Shares item text outside the store |

The tools enforce every "never" they can: `bench packet` refuses the author
and a repeat reviewer, `bench compare` flags an adjudicator who also reviewed,
and the schema refuses a frozen item without independent reviews.

## 2. Steps

1. **Packet.** `bench packet <store> --reviewer rev-1 --items id1,id2[,…]
   [--role adjudicator]` writes three files inside the store:
   `reviews/packets/<id>.md` (questions only: no key, solution, author or
   difficulty), `reviews/keys/<id>.md` (keys and reference solutions), and a
   blank form `reviews/forms/<id>.yaml`. Only `submitted`, `in_review` and
   `adjudication` items can be packed.
2. **Blind solve.** Using the packet only, the reviewer writes
   `answer_given` and `minutes` for every item.
3. **Checklist.** Then the reviewer opens the key sheet and fills in the
   checklist of `CONTENT_PIPELINE.md` §4.3 (clear wording, one defensible
   answer, sufficient data, key correct, solution correct, in syllabus,
   difficulty right for the track, no copied text), the decision (`accept`,
   `revise`, `reject`) and, for revise or reject, a reason code. Descriptive
   items get `self_assessed_match`, because no tool can score them. An accept
   needs every checklist answer true. A half-filled form is fine; it counts
   once it is complete.
4. **Compare.** `bench compare <store>` scores every blind answer against the
   key with the 0.5-A scorers and decides the next step for each item:

   | Result | Next step |
   |---|---|
   | Both reviewers accept and both blind answers match the key | `ready_to_freeze` |
   | Anything else after two reviews | `adjudication` |
   | Adjudicator accepts | `ready_to_freeze` |
   | Adjudicator says revise | `revise`: a new version, back to two fresh blind reviews |
   | Adjudicator rejects | `rejected`, kept with its reason code |
   | Fewer than two complete reviews | `incomplete` |

   A form for another version (its content hash differs) is ignored with a
   warning. A blind answer the scorer cannot read is flagged for
   adjudication.
5. **Adjudication.** A wrong key or unclear wording is fixed, which makes a
   new version that goes back to two fresh blind reviews. A reviewer's
   mistake is recorded and the item continues.
6. **Freeze.** `bench freeze <store>` is a dry run: it rebuilds every ready
   item as frozen and checks every freeze rule
   ([BENCHMARK_SPEC.md](BENCHMARK_SPEC.md) §5). `bench freeze <store> --write`
   then writes the reviews into the item files, sets `status: frozen`, and
   writes `manifests/freeze-<date>-<n>-items.yaml` with each item's id,
   version, content hash and file hash. The owner signs the manifest by
   filling in `signed_by` and `signed_on` and committing it. Frozen items
   never change.

Commit the store before any `--write`: those commands rewrite item files and
do not keep YAML comments.

## 3. The dry run (B10)

1. `python -m eie_eval bench init-store <empty folder> --synthetic`. A
   synthetic store accepts only synthetic items and uses the synthetic maps.
2. The owner writes about 10 synthetic items (stems starting with
   `[SYNTHETIC`), or copies them from `eval/fixtures/synthetic-items.yaml`.
3. `bench hash --write`, `bench check`, then `bench packet` for two reviewer
   ids and, after `bench compare`, an adjudicator id; fill the forms playing
   each role.
4. `bench freeze`, then `bench freeze --write`, and check the manifest.

Nothing in a dry run is real: no real answer or solution is exposed, nothing
is published, and the synthetic store is discarded afterwards.

## 4. What the reports show

`bench compare` and `bench freeze` write reports to the store's `reports/`
folder: item ids, next steps, reviewer ids, decisions, whether each blind
answer matched, and minutes. Never question text, answers or solutions.
