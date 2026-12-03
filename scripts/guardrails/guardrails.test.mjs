// Tests for the guardrails behind the Claude Code hooks and CI.
// Run: node --test scripts/guardrails/   (no npm install needed)
// Fake secrets are assembled at runtime so this file never contains one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCommand, writeTargets } from "./commands.mjs";
import { checkWritePath, dependenciesChanged, docDuties } from "./files.mjs";
import { findSecrets, forbiddenPath } from "./secrets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rule = (c) => checkCommand(c)?.rule ?? null;

test("commands: blocks merges, pushes to main, force pushes and deploys", () => {
  assert.equal(rule("gh pr merge 12 --squash"), "merge");
  assert.equal(rule("gh api -X PUT repos/o/r/pulls/12/merge"), "merge");
  assert.equal(
    rule("gh api -X PUT repos/o/r/pulls/12/ccr/auto_merge -f merge_method=squash"),
    "merge",
  );
  assert.equal(rule("git push origin main"), "push-to-main");
  assert.equal(rule("git push origin HEAD:main"), "push-to-main");
  assert.equal(rule("git push -u origin claude/feature && echo ok"), null);
  assert.equal(rule("git push --force origin claude/x"), "force-push");
  assert.equal(rule("git push -f origin claude/x"), "force-push");
  assert.equal(rule("git push --force-with-lease origin claude/x"), null);
  assert.equal(rule("git commit --no-verify -m x"), "skip-hooks");
  assert.equal(rule("npx vercel --prod"), "deploy");
  assert.equal(rule("npx supabase db push"), "hosted-supabase");
  assert.equal(rule("npx supabase db reset --linked"), "hosted-supabase");
  assert.equal(rule("npx supabase link --project-ref abc"), "hosted-supabase");
  assert.equal(
    rule("gcloud compute instances create gpu-1 --accelerator=type=nvidia-l4"),
    "gpu-or-cloud-compute",
  );
});

test("commands: blocks destructive deletes and secret reads, asks for paid APIs", () => {
  assert.equal(rule("rm -rf ."), "destructive-delete");
  assert.equal(rule("rm -rf supabase/migrations"), "destructive-delete");
  assert.equal(rule("git clean -fdx"), "destructive-delete");
  assert.equal(rule("rm -rf .next node_modules"), null);
  assert.equal(rule("cat supabase/.env"), "read-secrets");
  assert.equal(rule("cat .env"), "read-secrets");
  assert.equal(rule("cat .env.example"), null);
  assert.equal(checkCommand("curl https://api.anthropic.com/v1/messages -d @x")?.decision, "ask");
  assert.equal(checkCommand("curl https://api.openai.com/v1/chat")?.decision, "ask");
});

test("commands: review findings (quoting, bare pushes on main, rm forms, messages)", () => {
  const onMain = { currentBranch: "main", repoRoot: "/work/eie" };
  const onFeat = { currentBranch: "claude/x", repoRoot: "/work/eie" };
  const r = (c, ctx = onFeat) => checkCommand(c, ctx)?.rule ?? null;
  assert.equal(r("git push", onMain), "push-to-main");
  assert.equal(r("git push origin HEAD", onMain), "push-to-main");
  assert.equal(r("git checkout main && git merge feat && git push"), "push-to-main");
  assert.equal(r('git push origin "main"'), "push-to-main");
  assert.equal(r("git push origin 'main'"), "push-to-main");
  assert.equal(r("git push --mirror"), "push-to-main");
  assert.equal(r("git push --all origin"), "push-to-main");
  assert.equal(r("git push -uf origin claude/x"), "force-push");
  assert.equal(r("git push"), null);
  assert.equal(r("git push origin claude/x 2>&1 | tail -2"), null);
  assert.equal(r("grep -rn vercel docs src"), null);
  assert.equal(r("git log --grep vercel"), null);
  assert.equal(r("echo vercel"), null);
  assert.equal(r("rm -rf -- ."), "destructive-delete");
  assert.equal(r("rm --recursive --force ."), "destructive-delete");
  assert.equal(r("rm -rf ./.git"), "destructive-delete");
  assert.equal(r('rm -rf "$HOME"'), "destructive-delete");
  assert.equal(r("rm -rf /work/eie"), "destructive-delete");
  assert.equal(r("rm -rf /work"), "destructive-delete");
  assert.equal(r("rm -rf dist ."), "destructive-delete");
  assert.equal(r("rm -rf /work/eie/.next /work/eie/coverage"), null);
  assert.equal(r("find . -delete"), "destructive-delete");
  assert.equal(r("find .next -name '*.map' -delete"), null);
  assert.equal(r("git clean -nx"), null);
  assert.equal(r("git commit -m 'fix -n flag'"), null);
  assert.equal(r('git commit -m "add --no-verify docs"'), null);
  assert.equal(r("git commit -nm x"), "skip-hooks");
  assert.equal(r("cat .env.local"), "read-secrets");
  assert.equal(r("less .env.production"), "read-secrets");
  assert.equal(r("source .env"), "read-secrets");
  assert.equal(r("cat src/keyboard.key.ts"), null);
  assert.equal(r("cat certs/server.pem"), "read-secrets");
  assert.equal(r("grep -n NEXT_PUBLIC .env.example"), null);
});

test("commands: stabilisation audit bypasses are closed", () => {
  const ctx = { currentBranch: "claude/x", repoRoot: "/work/eie" };
  const r = (c) => checkCommand(c, ctx)?.rule ?? null;
  const d = (c) => checkCommand(c, ctx)?.decision ?? null;
  for (const c of [
    "gh -R o/r pr merge 1",
    "gh api graphql -f query='mutation{mergePullRequest(input:{}){x}}'",
    'bash -c "gh pr merge 1"',
    "eval gh pr merge 1",
    "sudo -u me gh pr merge 1",
    "timeout 60 gh pr merge 1",
    "xargs gh pr merge",
  ])
    assert.equal(r(c), "merge", c);
  for (const c of [
    "sh -c 'git push origin main'",
    "/usr/bin/git push origin main",
    "\\git push origin main",
    "nice -n 5 git push origin main",
    "git push --repo=origin main",
  ])
    assert.equal(r(c), "push-to-main", c);
  for (const c of ["env FOO=1 vercel --prod", "npx vercel@latest --prod", "pnpm dlx vercel"])
    assert.equal(r(c), "deploy", c);
  for (const c of [
    "npx supabase@latest db push",
    "supabase --workdir . db push",
    "psql postgresql://u:p@db.abc.supabase.co:5432/postgres",
    "curl https://api.supabase.com/v1/projects",
  ])
    assert.equal(r(c), "hosted-supabase", c);
  for (const c of ["grep KEY .env.local", "< .env.local cat", "cat .env*", "cat .en?.local"])
    assert.equal(r(c), "read-secrets", c);
  assert.equal(r("$(echo git) push origin main"), "obfuscated-command");
  assert.equal(r("rm -rf supabase/migrations/*"), "destructive-delete");
  assert.equal(d("rm -rf src/server"), "ask");
  assert.equal(d("echo Z2l0 | base64 -d | sh"), "ask");
  assert.equal(d("cd ../main && git push origin HEAD"), "ask");
  assert.equal(d("curl https://API.ANTHROPIC.COM/v1/messages"), "ask");
  assert.equal(d("node -e \"fetch('https://api.anthropic.com/v1')\""), "ask");
  // Still allowed
  for (const c of [
    "supabase db push --local",
    "x=$(date); echo $x",
    "for f in $(ls); do echo $f; done",
    "git commit -m 'mention supabase.co and $(date)'",
    "cat > .env.local <<EOF",
  ])
    assert.equal(r(c), null, c);
  assert.deepEqual(
    writeTargets("echo x > src/lib/database.types.ts; sed -i s/a/b/ f.sql; cat a | tee b; cp a c"),
    ["src/lib/database.types.ts", "f.sql", "b", "c"],
  );
});

test("secrets: audit additions", () => {
  const rules = (t) => findSecrets(t).map((f) => f.rule);
  const k = (p, n) => p + "A".repeat(n);
  assert.ok(rules(k("sk-proj-ab_cd-", 40)).includes("OpenAI-style API key"));
  assert.ok(rules(k("sk_live_", 24)).includes("Stripe secret key"));
  assert.ok(
    rules("postgresql://postgres:" + "hunter2x" + "@db.abc.supabase.co:5432/postgres").includes(
      "database URL with password",
    ),
  );
  assert.deepEqual(rules("postgresql://postgres:postgres@127.0.0.1:54322/postgres"), []);
  assert.ok(rules("JWT_SECRET=" + "k".repeat(32)).length > 0);
});

test("commands: everyday engineering is allowed", () => {
  for (const c of [
    "npm run typecheck && npm run lint && npm test",
    "npx supabase start -x studio",
    "npx supabase db reset",
    "npx supabase test db",
    "git commit -m 'feat: x'",
    "git push -u origin claude/project-thread-7vkdd5",
    "node scripts/evaluate-engine.ts > /tmp/x.json",
    "gh api repos/o/r/pulls/12",
  ])
    assert.equal(checkCommand(c), null, c);
});

test("secrets: detects real-looking keys without echoing them", () => {
  const anthropic = ["sk", "ant", "api03", "A".repeat(40)].join("-");
  const aws = "AKIA" + "ABCDEFGHIJKLMNOP";
  const gh = "ghp_" + "a".repeat(36);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwt = (role) =>
    `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: "supabase", role })}.${"s".repeat(30)}`;
  const text = [
    `key=${anthropic}`,
    "ok line",
    aws,
    gh,
    `x: ${jwt("service_role")}`,
    `anon: ${jwt("anon")}`,
  ].join("\n");
  const found = findSecrets(text);
  assert.deepEqual(
    found.map((f) => f.line),
    [1, 3, 4, 5],
  );
  assert.ok(found.every((f) => !JSON.stringify(f).includes(anthropic)));
  assert.equal(findSecrets(`k=${anthropic} # secret-scan: allow`).length, 0);
  assert.equal(findSecrets("SUPABASE_SERVICE_ROLE_KEY=").length, 0);
  assert.equal(findSecrets("SUPABASE_SERVICE_ROLE_KEY=" + "x9".repeat(15)).length, 1);
});

test("paths: forbidden, generated and applied-migration files", () => {
  assert.ok(forbiddenPath(".env"));
  assert.ok(forbiddenPath("supabase/.env"));
  assert.ok(forbiddenPath(".env.production"));
  assert.equal(forbiddenPath(".env.example"), null);
  assert.equal(forbiddenPath(".env.local"), null);
  assert.ok(forbiddenPath("models/x.safetensors"));
  assert.ok(forbiddenPath("eval/bench/private/items.yaml"));
  const onMain = new Set(["supabase/migrations/20261202100000_identity_foundation.sql"]);
  const ctx = { existsOnMain: (p) => onMain.has(p) };
  assert.match(checkWritePath("supabase/seed/questions.sql", ctx), /generated/);
  assert.match(
    checkWritePath("supabase/migrations/20261202100000_identity_foundation.sql", ctx),
    /applied/,
  );
  assert.match(checkWritePath("supabase/migrations/new.sql", ctx), /named/);
  assert.equal(checkWritePath("supabase/migrations/20261203090000_content_sources.sql", ctx), null);
  assert.equal(checkWritePath("src/server/exams/attempt-service.ts", ctx), null);
});

test("doc duties: migrations need schema docs and pgTAP; deps need an ADR", () => {
  const m = docDuties(["supabase/migrations/20261203090000_x.sql"]);
  assert.equal(m.errors.length, 2);
  const ok = docDuties([
    "supabase/migrations/20261203090000_x.sql",
    "supabase/tests/database/07_x.test.sql",
    "docs/DATABASE_SCHEMA.md",
    "docs/PROGRESS.md",
  ]);
  assert.deepEqual(ok, { errors: [], warnings: [] });
  assert.equal(docDuties(["package.json"], { dependenciesChanged: true }).errors.length, 1);
  assert.ok(dependenciesChanged('{"dependencies":{"a":"1"}}', '{"dependencies":{"a":"2"}}'));
  assert.ok(
    !dependenciesChanged(
      '{"scripts":{"x":"1"},"dependencies":{}}',
      '{"scripts":{"x":"2"},"dependencies":{}}',
    ),
  );
});

// End-to-end: run the real hook scripts the way Claude Code does (JSON on stdin).
function hook(name, input) {
  return execFileSync("node", [path.join(root, ".claude/hooks", name)], {
    input: JSON.stringify({ cwd: root, ...input }),
    encoding: "utf8",
  });
}

test("hook scripts: deny with PreToolUse JSON, stay silent when allowed", () => {
  const denied = JSON.parse(
    hook("pre-bash.mjs", { tool_name: "Bash", tool_input: { command: "gh pr merge 5" } }),
  );
  assert.equal(denied.hookSpecificOutput.permissionDecision, "deny");
  assert.equal(
    hook("pre-bash.mjs", { tool_name: "Bash", tool_input: { command: "npm test" } }),
    "",
  );
  const secret = "AKIA" + "QWERTYUIOPASDFGH";
  const w = JSON.parse(
    hook("pre-write.mjs", {
      tool_name: "Write",
      tool_input: { file_path: path.join(root, "src/x.ts"), content: `const k = "${secret}";` },
    }),
  );
  assert.equal(w.hookSpecificOutput.permissionDecision, "deny");
  assert.ok(!w.hookSpecificOutput.permissionDecisionReason.includes(secret));
  const gen = JSON.parse(
    hook("pre-write.mjs", {
      tool_name: "Edit",
      tool_input: { file_path: path.join(root, "src/lib/database.types.ts"), new_string: "x" },
    }),
  );
  assert.match(gen.hookSpecificOutput.permissionDecisionReason, /db:types/);
  // A file in another worktree is judged against that worktree's own root.
  const wt = mkdtempSync(path.join(tmpdir(), "eie-wt-"));
  execFileSync("git", ["init", "-q"], { cwd: wt });
  const other = JSON.parse(
    hook("pre-write.mjs", {
      tool_name: "Edit",
      tool_input: { file_path: path.join(wt, "supabase/seed/questions.sql"), new_string: "x" },
    }),
  );
  assert.match(other.hookSpecificOutput.permissionDecisionReason, /generated/);
  assert.equal(
    hook("pre-write.mjs", {
      tool_name: "Write",
      tool_input: { file_path: path.join(root, "src/ok.ts"), content: "export {};" },
    }),
    "",
  );
});

test("stop hook: blocks once on a missing doc duty, never loops", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eie-stop-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync(
    "git",
    ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init"],
    { cwd: dir },
  );
  execFileSync("mkdir", ["-p", "supabase/migrations"], { cwd: dir });
  writeFileSync(path.join(dir, "supabase/migrations/20261203090000_x.sql"), "create table x();\n");
  const run = (extra) =>
    execFileSync("node", [path.join(root, ".claude/hooks/stop-check.mjs")], {
      input: JSON.stringify({ cwd: dir, ...extra }),
      encoding: "utf8",
    });
  const out = JSON.parse(run({}));
  assert.equal(out.decision, "block");
  assert.match(out.reason, /DATABASE_SCHEMA/);
  assert.equal(run({ stop_hook_active: true }), "");
});
