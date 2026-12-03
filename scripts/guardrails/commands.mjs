/**
 * Shell-command guardrails for Claude Code (PreToolUse hook on Bash).
 *
 * These encode CLAUDE.md §6 and the owner's standing rules as deterministic
 * checks: no direct merges (only scripts/dev/merge-pr.mjs, under the owner's
 * standing merge conditions), no pushes to main, no force pushes, nothing that touches
 * a hosted Supabase project or deploys, no paid model APIs or GPUs without
 * approval, no destructive deletes. "deny" blocks; "ask" asks the person.
 *
 * The command is split into simple commands (on ; && || | & and newlines) and
 * each is tokenised with quotes removed, so commit messages and grep patterns
 * do not trigger rules and quoting does not hide arguments. This catches
 * honest mistakes; it is not a security boundary (a command assembled at
 * runtime can evade it), so branch protection and CI remain the real controls.
 */
import path from "node:path";

/** @typedef {{ decision: "deny" | "ask", rule: string, reason: string }} CommandVerdict */
/** @typedef {{ currentBranch?: string | null, repoRoot?: string | null }} CommandContext */

const REASONS = {
  merge:
    "Merge only through `node scripts/dev/merge-pr.mjs <number>`, which checks the owner's merge conditions on the exact head commit (standing authorization 2026-12-03, docs/PHASE1_APPROVAL.md §0). PRs that need a human decision are never self-merged.",
  "push-to-main":
    "Never push to main directly (CLAUDE.md §7). Push your feature branch and open a PR.",
  "force-push":
    "Force pushes can destroy history. Use --force-with-lease only on your own branch, or merge instead.",
  "skip-hooks": "Do not bypass git hooks; fix what they report.",
  "hosted-supabase":
    "This touches a hosted Supabase project. Only the local stack is used without approval; production changes need the owner (CLAUDE.md §6).",
  deploy: "Deployments need the owner's approval (CLAUDE.md §6).",
  "gpu-or-cloud-compute":
    "Starting cloud or GPU instances costs money and needs the owner's approval (CLAUDE.md §6, ₹0 limit).",
  "destructive-delete":
    "This deletes the repository, its history, migrations, source or ignored local files (.env.local). Delete specific files instead.",
  "read-secrets":
    "Do not read or copy secret files. Use .env.example for names and ask the owner for values.",
  "paid-model-api":
    "This calls a hosted model API, which can cost money. Paid API usage needs the owner's approval (₹0 limit). Use the mock providers in eval/ instead.",
  "publish-package": "Publishing a package is an external, irreversible action.",
  "obfuscated-command":
    "The program name is built at run time (command substitution), so the guardrails cannot check it. Write the command out.",
  "shell-from-stdin":
    "Piping text into a shell runs code the guardrails cannot see. Save it as a script, read it, then run it.",
  "push-unknown-branch":
    "This pushes from another directory or worktree, so the branch is unknown here. Confirm it is not main.",
  "recursive-delete-in-repo":
    "This recursively deletes a directory inside a protected part of the repository. Confirm it is intended.",
  "self-modify-guardrails":
    "This changes the guardrails themselves (.claude/settings.json, .claude/hooks, scripts/guardrails). Confirm with the owner.",
};

const MAIN = /^(?:refs\/heads\/)?(?:main|master)$/;
const PROTECTED_DIRS = /^(?:\.git|supabase|supabase\/migrations|docs|src|eval|scripts|\.claude)$/;
const MODEL_HOSTS =
  /\b(?:api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.mistral\.ai|api\.together\.xyz|api\.groq\.com|api\.cohere\.(?:ai|com)|api\.deepseek\.com|openrouter\.ai)\b/i;

/** Splits a command line into simple commands, respecting quotes. */
export function splitCommands(command) {
  const parts = [];
  let cur = "";
  let quote = null;
  const s = command.replace(/\\\n/g, " ");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "|" || ch === "&" || ch === "(" || ch === ")") {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Shell-like tokens with quotes removed (no expansion). */
export function tokenize(simple) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let started = false;
  for (const ch of simple) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (started || cur) tokens.push(cur);
      cur = "";
      started = false;
      continue;
    }
    cur += ch;
    started = true;
  }
  if (started || cur) tokens.push(cur);
  return tokens;
}

/** A program token as the shell would run it: no backslashes, no path, no @version. */
export function baseName(token) {
  return (token ?? "")
    .replace(/\\/g, "")
    .split("/")
    .pop()
    .replace(/@[^@/]*$/, "");
}

/** Wrappers that run another command, with their options that take a value. */
const WRAPPERS = {
  sudo: ["-u", "-g", "-C", "-h", "-p", "-U", "-r", "-t"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-S", "--unset", "--chdir"],
  command: [],
  time: ["-f", "-o"],
  exec: ["-a"],
  nohup: [],
  nice: ["-n", "--adjustment"],
  ionice: ["-c", "-n", "-p"],
  stdbuf: ["-i", "-o", "-e"],
  timeout: ["-s", "-k", "--signal", "--kill-after"],
  xargs: ["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "--max-args", "--max-procs"],
  watch: ["-n", "-d", "--interval"],
};
const RUNNER_OPTS = ["-p", "--package", "-c", "--call", "--node-options"];

/**
 * Drops env assignments, wrappers (sudo, env, timeout, xargs, ...) and package
 * runners (npx, npm exec, pnpm/yarn dlx, bunx), so `/usr/bin/git`,
 * `env X=1 vercel` and `npx supabase@latest db push` are checked as the
 * program they run.
 */
function program(tokens) {
  let i = 0;
  for (let guard = 0; guard < 20 && i < tokens.length; guard++) {
    const t = tokens[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) {
      i++;
      continue;
    }
    const b = baseName(t);
    if (b in WRAPPERS) {
      i++;
      while (i < tokens.length && tokens[i].startsWith("-")) {
        const opt = tokens[i];
        i += WRAPPERS[b].includes(opt) ? 2 : 1;
        if (opt === "--") break;
      }
      // timeout DURATION cmd
      if (b === "timeout" && i < tokens.length && /^\d/.test(tokens[i])) i++;
      continue;
    }
    if (
      b === "npx" ||
      b === "bunx" ||
      (["npm", "pnpm", "yarn", "bun"].includes(b) && ["exec", "dlx", "x"].includes(tokens[i + 1]))
    ) {
      i += b === "npx" || b === "bunx" ? 1 : 2;
      while (i < tokens.length && tokens[i].startsWith("-")) {
        const opt = tokens[i];
        i += RUNNER_OPTS.includes(opt) ? 2 : 1;
        if (opt === "--") break;
      }
      continue;
    }
    break;
  }
  const rest = tokens.slice(i);
  if (rest.length) rest[0] = baseName(rest[0]);
  return rest;
}

const shortFlags = (args) => args.filter((a) => /^-[A-Za-z]+$/.test(a)).join("");
const hasLong = (args, ...names) =>
  args.some((a) => names.some((n) => a === n || a.startsWith(`${n}=`)));

/** Arguments after the git subcommand, skipping global options like -C dir. */
function gitSub(tokens) {
  let i = 1;
  let elsewhere = false;
  while (i < tokens.length && tokens[i].startsWith("-")) {
    if (
      ["-C", "--git-dir", "--work-tree"].includes(tokens[i]) ||
      /^--(?:git-dir|work-tree)=/.test(tokens[i])
    )
      elsewhere = true;
    i += ["-C", "-c", "--git-dir", "--work-tree"].includes(tokens[i]) ? 2 : 1;
  }
  return { sub: tokens[i], args: tokens.slice(i + 1), elsewhere };
}

function checkGit(args, sub, ctx) {
  if (sub === "push") {
    const flags = shortFlags(args);
    if (hasLong(args, "--mirror", "--all")) return "push-to-main";
    if (hasLong(args, "--force") || /f/.test(flags) || args.some((a) => /^\+/.test(a)))
      return "force-push";
    if (hasLong(args, "--no-verify")) return "skip-hooks";
    const positional = args.filter((a) => !a.startsWith("-"));
    // With --repo the remote is named by the option, so every positional is a refspec.
    const refspecs = hasLong(args, "--repo") ? positional : positional.slice(1);
    for (const r of refspecs) {
      const dst = r.includes(":") ? r.split(":").pop() : r;
      if (MAIN.test(dst)) return "push-to-main";
      if ((dst === "HEAD" || dst === "@") && MAIN.test(ctx.currentBranch ?? ""))
        return "push-to-main";
    }
    if (refspecs.length === 0 && MAIN.test(ctx.currentBranch ?? "")) return "push-to-main";
    if (
      ctx.branchUnknown &&
      (refspecs.length === 0 || refspecs.some((r) => /^(?:HEAD|@)(?::|$)/.test(r)))
    )
      return "push-unknown-branch";
    return null;
  }
  if (sub === "commit" || sub === "merge" || sub === "rebase" || sub === "am") {
    if (hasLong(args, "--no-verify")) return "skip-hooks";
    if (sub === "commit" && /n/.test(shortFlags(args))) return "skip-hooks";
    return null;
  }
  if (sub === "clean") {
    const flags = shortFlags(args);
    if (/x/i.test(flags) && !/n/.test(flags) && !hasLong(args, "--dry-run"))
      return "destructive-delete";
  }
  return null;
}

function isProtectedPath(p, ctx) {
  const raw = p.replace(/\/+$/, "") || "/";
  if (["/", "~", "$HOME", "${HOME}", ".", "..", "*", "./*", "~/*", ".*", "./.*"].includes(raw))
    return true;
  const rel = raw.replace(/^\.\//, "");
  if (PROTECTED_DIRS.test(rel)) return true;
  if (ctx.repoRoot) {
    const abs = path.resolve(ctx.repoRoot, raw.replace(/^~(?=\/|$)/, process.env.HOME ?? "~"));
    if (abs === ctx.repoRoot || ctx.repoRoot.startsWith(abs + path.sep)) return true; // the repo or a parent of it
    const relToRoot = path.relative(ctx.repoRoot, abs);
    if (!relToRoot.startsWith("..") && PROTECTED_DIRS.test(relToRoot.split(path.sep).join("/")))
      return true;
  }
  return false;
}

const SECRET_FILE = /(?:^|\/)(?:\.env(?!\.example$)(?:\.[^/]+)?|[^/]+\.(?:pem|p12|pfx|key))$/;
const READERS = new Set([
  "cat",
  "less",
  "more",
  "head",
  "tail",
  "bat",
  "cp",
  "scp",
  "source",
  ".",
  "xxd",
  "od",
  "strings",
  "base64",
]);

/** @returns {string | null} the rule name */
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "fish"]);
const SUPABASE_HOST = /(?:[a-z0-9-]+\.)*supabase\.(?:co|com|in|net)\b/i;
const NETWORK_TOOLS = new Set([
  "psql",
  "pg_dump",
  "pg_dumpall",
  "pg_restore",
  "pgcli",
  "curl",
  "wget",
  "http",
  "https",
  "xh",
  "node",
  "python",
  "python3",
  "deno",
  "bun",
  "ruby",
  "perl",
]);
const SECRET_SAFE = new Set(["ls", "rm", "touch", "mkdir", "stat", "test", "[", "echo", "printf"]);

/** Whether a glob such as `.env*` or `.en?.local` could match a secret file name. */
function globMayMatchSecret(tok) {
  if (!/[*?[]/.test(tok)) return false;
  const base = tok.split("/").pop();
  const re = new RegExp(
    `^${base
      .replace(/[.+^${}()|\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".")
      .replace(/\[!?([^\]]*)\]/g, "[$1]")}$`,
  );
  return [".env", ".env.local", ".env.production", "server.key", "id.pem"].some((n) => re.test(n));
}

/** @returns {string | null} the rule name */
function checkSimple(rawTokens, ctx, depth = 0) {
  // Input redirects (`< .env.local cmd`, `cmd <.env.local`) read the file.
  for (let i = 0; i < rawTokens.length; i++) {
    const m = /^\d*<(.*)$/.exec(rawTokens[i]);
    if (!m) continue;
    const target = m[1] || rawTokens[i + 1] || "";
    if (SECRET_FILE.test(target) || globMayMatchSecret(target)) return "read-secrets";
  }
  // Drop output redirects and the file each writes to (writes are checked by writeTargets).
  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const x = rawTokens[i];
    if (/^\d*>>?&?$/.test(x) || /^\d*<$/.test(x)) {
      i++;
      continue;
    }
    if (/^\d*[<>]/.test(x)) continue;
    tokens.push(x);
  }
  const t = program(tokens);
  const [cmd, ...args] = t;
  if (!cmd) return null;
  if (SHELLS.has(cmd)) {
    const c = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
    if (c >= 0 && args[c + 1] !== undefined) {
      const inner = depth < 3 ? checkCommand(args[c + 1], ctx, depth + 1) : null;
      return inner?.rule ?? null;
    }
    if (args.every((a) => a.startsWith("-"))) return "shell-from-stdin";
    return null;
  }
  if (cmd === "eval") {
    const inner = depth < 3 ? checkCommand(args.join(" "), ctx, depth + 1) : null;
    return inner?.rule ?? null;
  }
  if (
    !SECRET_SAFE.has(cmd) &&
    args.some((a) => !a.startsWith("-") && (SECRET_FILE.test(a) || globMayMatchSecret(a)))
  )
    return "read-secrets";
  if (NETWORK_TOOLS.has(cmd)) {
    if (args.some((a) => SUPABASE_HOST.test(a))) return "hosted-supabase";
    if (args.some((a) => MODEL_HOSTS.test(a))) return "paid-model-api";
  }
  if (cmd === "git") {
    const { sub, args: gargs, elsewhere } = gitSub(t);
    return checkGit(gargs, sub, { ...ctx, branchUnknown: ctx.branchUnknown || elsewhere });
  }
  if (cmd === "gh") {
    let g = args;
    while (g.length && g[0].startsWith("-"))
      g = ["-R", "--repo", "--hostname"].includes(g[0]) ? g.slice(2) : g.slice(1);
    if (g[0] === "pr" && g[1] === "merge") return "merge";
    if (g[0] === "repo" && g[1] === "delete") return "destructive-delete";
    if (g[0] === "api") {
      if (g.some((a) => /\/pulls\/\d+\/merge\b|\/auto_merge\b/.test(a))) return "merge";
      if (g.some((a) => /mergePullRequest|enablePullRequestAutoMerge|mergeBranch/i.test(a)))
        return "merge";
      if (
        g.some((a) => /(?:^|=)DELETE$/i.test(a)) &&
        g.some((a) => /\/git\/refs\/heads\/(?:main|master)\b/.test(a))
      )
        return "push-to-main";
    }
    return null;
  }
  if (cmd === "supabase") {
    const VALUE_OPTS = [
      "--workdir",
      "--profile",
      "--network-id",
      "-o",
      "--output",
      "--experimental",
    ];
    const words = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i].startsWith("-")) {
        if (VALUE_OPTS.includes(args[i])) i++;
        continue;
      }
      words.push(args[i]);
    }
    const sub = words.slice(0, 2).join(" ");
    if (sub === "db push" && hasLong(args, "--local")) return null;
    if (
      /^(?:link|db push|functions deploy|secrets set|projects (?:create|delete)|branches (?:create|delete))/.test(
        sub,
      )
    )
      return "hosted-supabase";
    if (hasLong(args, "--linked", "--project-ref", "--db-url") && !hasLong(args, "--local"))
      return "hosted-supabase";
    return null;
  }
  if (
    cmd === "vercel" ||
    (cmd === "netlify" && args[0] === "deploy") ||
    (["fly", "flyctl"].includes(cmd) && args[0] === "deploy")
  )
    return "deploy";
  if (
    cmd === "gcloud" &&
    ((args[0] === "compute" && args[1] === "instances" && args[2] === "create") ||
      (["ai", "ml-engine"].includes(args[0]) &&
        args.some((a) => ["create", "deploy", "submit"].includes(a))))
  )
    return "gpu-or-cloud-compute";
  if (
    (cmd === "aws" && args[0] === "ec2" && args[1] === "run-instances") ||
    (cmd === "az" && args[0] === "vm" && args[1] === "create")
  )
    return "gpu-or-cloud-compute";
  if (cmd === "rm") {
    const dashdash = args.indexOf("--");
    const opts = dashdash >= 0 ? args.slice(0, dashdash) : args.filter((a) => a.startsWith("-"));
    const operands =
      dashdash >= 0 ? args.slice(dashdash + 1) : args.filter((a) => !a.startsWith("-"));
    const recursive = /r/i.test(shortFlags(opts)) || hasLong(opts, "--recursive");
    if (recursive && operands.some((o) => isProtectedPath(o, ctx))) return "destructive-delete";
    if (recursive) {
      const inside = (o) => {
        const rel = o.replace(/^\.\//, "");
        const top = rel.split("/")[0];
        return PROTECTED_DIRS.test(top) || /^supabase\/migrations\//.test(rel);
      };
      // A glob over a protected directory deletes all of it.
      if (
        operands.some(
          (o) =>
            /[*?[]/.test(o) &&
            inside(o) &&
            /^[^*?[]+\/[*?[]/.test(o.replace(/^\.\//, "")) &&
            PROTECTED_DIRS.test(o.replace(/^\.\//, "").replace(/\/[^/]*$/, "")),
        )
      )
        return "destructive-delete";
      if (operands.some(inside)) return "recursive-delete-in-repo";
    }
    return null;
  }
  if (cmd === "find" && args.includes("-delete")) {
    const roots = args.slice(
      0,
      Math.max(
        0,
        args.findIndex((a) => a.startsWith("-")),
      ),
    );
    if ((roots.length ? roots : ["."]).some((r) => isProtectedPath(r, ctx)))
      return "destructive-delete";
  }
  if (READERS.has(cmd) && args.some((a) => !a.startsWith("-") && SECRET_FILE.test(a)))
    return "read-secrets";
  if ((cmd === "npm" && args[0] === "publish") || (cmd === "twine" && args[0] === "upload"))
    return "publish-package";
  return null;
}

const ASK = new Set([
  "paid-model-api",
  "publish-package",
  "shell-from-stdin",
  "push-unknown-branch",
  "recursive-delete-in-repo",
  "self-modify-guardrails",
]);

// Command substitution or backticks where a program name belongs.
const SUBSTITUTED_PROGRAM =
  /(?:^|[;&|(]|\b(?:then|do|else)\b)\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:\$\(|`|\$\{)/;

/**
 * @param {string} command
 * @param {CommandContext} [ctx]
 * @returns {CommandVerdict | null}
 */
export function checkCommand(command, ctx = {}, depth = 0) {
  let branch = ctx.currentBranch ?? null;
  let branchUnknown = !!ctx.branchUnknown;
  let ask = null;
  if (SUBSTITUTED_PROGRAM.test(command))
    return { decision: "deny", rule: "obfuscated-command", reason: REASONS["obfuscated-command"] };
  for (const simple of splitCommands(command)) {
    const tokens = tokenize(simple);
    if (baseName(program(tokens)[0]) === "cd" || baseName(program(tokens)[0]) === "pushd")
      branchUnknown = true;
    const rule = checkSimple(tokens, { ...ctx, currentBranch: branch, branchUnknown }, depth);
    // Track `git checkout main` / `git switch main` earlier in the same line.
    const p = program(tokens);
    if (p[0] === "git") {
      const { sub, args } = gitSub(p);
      if ((sub === "checkout" || sub === "switch") && args.length)
        branch = args.filter((a) => !a.startsWith("-")).pop() ?? branch;
    }
    if (!rule) continue;
    if (!ASK.has(rule)) return { decision: "deny", rule, reason: REASONS[rule] };
    ask ??= { decision: "ask", rule, reason: REASONS[rule] };
  }
  return ask;
}

/**
 * Files a command writes: output redirects, tee, sed -i, cp/mv/install
 * destinations. The Bash hook checks each with the same rules as Edit/Write.
 *
 * @param {string} command
 * @returns {string[]}
 */
export function writeTargets(command) {
  const out = [];
  for (const simple of splitCommands(command)) {
    const raw = tokenize(simple);
    for (let i = 0; i < raw.length; i++) {
      const m = /^\d*>>?\|?(.*)$/.exec(raw[i]);
      if (m && !raw[i].startsWith("<")) {
        const target = m[1] || raw[i + 1];
        if (target && !/^&\d*$/.test(target) && target !== "/dev/null") out.push(target);
      }
    }
    const t = program(raw.filter((x) => !/^\d*[<>]/.test(x)));
    const [cmd, ...args] = t;
    const positional = args.filter((a) => !a.startsWith("-"));
    if (cmd === "tee") out.push(...positional);
    if (
      cmd === "sed" &&
      args.some((a) => /^-[A-Za-z]*i|^--in-place/.test(a)) &&
      positional.length > 1
    )
      out.push(...positional.slice(1));
    if (["cp", "mv", "install", "ln", "rsync"].includes(cmd) && positional.length > 1)
      out.push(positional[positional.length - 1]);
  }
  return out;
}
