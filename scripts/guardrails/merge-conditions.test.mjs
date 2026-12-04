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

test("knowledge reviews: agent commits cannot add review records or edit the reviewer list", async () => {
  const { agentReviewViolations, touchesHumanReview } = await import("./knowledge-reviews.mjs");
  const agent = "feat: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>";
  const human = "review: accept phy.proj.range";
  const reviewLine = ["      - reviewer: reviewer:anita", "        outcome: accept"];
  const commits = (message, path, added, status) => [
    { sha: "abcdef1234", message, changes: [{ path, added, status }] },
  ];
  assert.equal(
    agentReviewViolations(commits(agent, "knowledge/formulas.yaml", reviewLine)).length,
    1,
  );
  assert.equal(
    agentReviewViolations(
      commits(agent, "knowledge/formulas.yaml", ['  - { reviewer: "owner", outcome: accept }']),
    ).length,
    1,
  );
  assert.equal(
    agentReviewViolations(commits(human, "knowledge/formulas.yaml", reviewLine)).length,
    0,
  );
  assert.equal(
    agentReviewViolations(commits(agent, "knowledge/formulas.yaml", ['    author: "agent:claude"']))
      .length,
    0,
  );
  assert.equal(
    agentReviewViolations(commits(agent, "knowledge/reviewers.yaml", ["  - reviewer:x1"])).length,
    1,
  );
  for (const spelling of [
    '      - "reviewer": "reviewer:a1"',
    "      - 'reviewer': owner",
    "      - reviewer:",
    "        contentHash: abc",
    "    reviews: [{reviewer: owner}]",
  ])
    assert.equal(touchesHumanReview("knowledge/formulas.yaml", [spelling]), true, spelling);
  assert.equal(
    touchesHumanReview("knowledge/formulas.yaml", ['    statement: "a reviewer said so"']),
    false,
  );
  // Creating the empty list is allowed; adding a name or editing it is not.
  assert.equal(touchesHumanReview("knowledge/reviewers.yaml", ["reviewers: []"], "added"), false);
  assert.equal(touchesHumanReview("knowledge/reviewers.yaml", ["reviewers: []"], "modified"), true);
});

test("merge conditions: a PR recording human reviews is never self-merged", () => {
  const withReview = good();
  withReview.files = [
    {
      filename: "knowledge/formulas.yaml",
      status: "modified",
      patch: "@@\n+      - reviewer: reviewer:anita",
    },
  ];
  assert.equal(evaluateMergeConditions(withReview).ok, false);
  const listEdit = good();
  listEdit.files = [
    { filename: "knowledge/reviewers.yaml", status: "modified", patch: "@@\n+  - reviewer:x1" },
  ];
  assert.equal(evaluateMergeConditions(listEdit).ok, false);
  const noPatch = good();
  noPatch.files = [{ filename: "knowledge/formulas.yaml", status: "modified" }];
  assert.equal(evaluateMergeConditions(noPatch).ok, false);
  const plain = good();
  plain.files = [
    { filename: "knowledge/formulas.yaml", status: "modified", patch: "@@\n+    expr: u + a*t" },
  ];
  assert.equal(evaluateMergeConditions(plain).ok, true);
});

test("EIE-06 rankings: agent commits cannot add expert judgements", async () => {
  const { agentReviewViolations, touchesHumanReview } = await import("./knowledge-reviews.mjs");
  const agent = "feat: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>";
  const path = "eval/engine/rankings/eie06-cbse-v1.yaml";
  const judgement = ['  - { a: c01, b: c07, harder: b, judge: "reviewer:r1" }'];
  const commit = (message, added) => [
    { sha: "abcdef1234", message, changes: [{ path, added, status: "added" }] },
  ];
  assert.equal(agentReviewViolations(commit(agent, judgement)).length, 1);
  assert.equal(agentReviewViolations(commit("review: judgements", judgement)).length, 0);
  // Any agent change under the rankings directory counts, in any spelling or format.
  for (const added of [
    ["items:", "  - { id: c01, stem: x }"],
    ['"jud\\x67ements":'],
    ["? judgements", ": - { a: c01, b: c07, harder: b, judge: reviewer:r1 }"],
    ['{"\\u006audgements":[]}'],
  ])
    assert.equal(agentReviewViolations(commit(agent, added)).length, 1);
  assert.equal(touchesHumanReview(path, null), true);
});
