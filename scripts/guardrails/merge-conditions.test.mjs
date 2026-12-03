// Tests for the owner's standing merge conditions (docs/PHASE1_APPROVAL.md §0).
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCommand } from "./commands.mjs";
import { evaluateMergeConditions } from "./merge-conditions.mjs";

const good = () => ({
  pr: {
    state: "open",
    draft: false,
    base: "main",
    headSha: "abc",
    mergeable: true,
    mergeableState: "clean",
    labels: [],
  },
  checkRuns: [
    { name: "app", status: "completed", conclusion: "success" },
    { name: "guardrails", status: "completed", conclusion: "success" },
  ],
  reviews: [],
  files: ["src/server/engine/x.ts", "docs/PROGRESS.md", ".env.example"],
});

test("merge conditions: a clean, green internal PR passes", () => {
  assert.deepEqual(evaluateMergeConditions(good()), { ok: true, failures: [] });
});

test("merge conditions: red, running or missing CI blocks", () => {
  const red = good();
  red.checkRuns[0].conclusion = "failure";
  assert.equal(evaluateMergeConditions(red).ok, false);
  const running = good();
  running.checkRuns[1] = { name: "guardrails", status: "in_progress", conclusion: null };
  assert.equal(evaluateMergeConditions(running).ok, false);
  assert.equal(evaluateMergeConditions({ ...good(), checkRuns: [] }).ok, false);
  const superseded = good();
  superseded.checkRuns = [
    { id: 1, name: "guardrails", status: "completed", conclusion: "cancelled" },
    { id: 2, name: "guardrails", status: "completed", conclusion: "success" },
  ];
  assert.equal(evaluateMergeConditions(superseded).ok, true);
  superseded.checkRuns.reverse();
  assert.equal(evaluateMergeConditions(superseded).ok, true);
  superseded.checkRuns.push({
    id: 3,
    name: "guardrails",
    status: "completed",
    conclusion: "failure",
  });
  assert.equal(evaluateMergeConditions(superseded).ok, false);
});

test("merge conditions: conflicts, wrong base, moved head, drafts block", () => {
  const g = good();
  assert.equal(
    evaluateMergeConditions({ ...g, pr: { ...g.pr, mergeableState: "dirty" } }).ok,
    false,
  );
  assert.equal(evaluateMergeConditions({ ...g, pr: { ...g.pr, base: "feature" } }).ok, false);
  assert.equal(evaluateMergeConditions({ ...g, expectedHeadSha: "def" }).ok, false);
  const full = { ...g, pr: { ...g.pr, headSha: "169a089fa4cdb355cce4777abc890127567d4ec0" } };
  assert.equal(evaluateMergeConditions({ ...full, expectedHeadSha: "169a089" }).ok, true);
  assert.equal(evaluateMergeConditions({ ...full, expectedHeadSha: "169a" }).ok, false);
  assert.equal(evaluateMergeConditions({ ...g, pr: { ...g.pr, draft: true } }).ok, false);
});

test("merge conditions: requested changes and human-review labels block", () => {
  const g = good();
  const r = evaluateMergeConditions({
    ...g,
    reviews: [
      { user: "a", state: "CHANGES_REQUESTED" },
      { user: "b", state: "APPROVED" },
    ],
  });
  assert.equal(r.ok, false);
  const resolved = evaluateMergeConditions({
    ...g,
    reviews: [
      { user: "a", state: "CHANGES_REQUESTED" },
      { user: "a", state: "APPROVED" },
    ],
  });
  assert.equal(resolved.ok, true);
  assert.equal(
    evaluateMergeConditions({ ...g, pr: { ...g.pr, labels: ["needs-owner"] } }).ok,
    false,
  );
});

test("merge conditions: secrets, private benchmark and student data paths block", () => {
  for (const f of [
    ".env",
    ".env.local",
    "config/.env.production",
    "keys/id_rsa",
    "eval/store/items/x.yaml",
    "student-data/a.csv",
  ]) {
    assert.equal(evaluateMergeConditions({ ...good(), files: [f] }).ok, false, f);
  }
});

test("merge conditions: the merge script is the only path the Bash guardrail allows", () => {
  assert.equal(checkCommand("node scripts/dev/merge-pr.mjs 15 --expect abc"), null);
  assert.equal(checkCommand("gh api -X PUT repos/o/r/pulls/12/merge")?.rule, "merge");
});
