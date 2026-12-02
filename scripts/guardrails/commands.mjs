/**
 * Shell-command guardrails for Claude Code (PreToolUse hook on Bash).
 *
 * These encode CLAUDE.md §6 and the owner's standing rules as deterministic
 * checks: no merges, no pushes to main, no force pushes, nothing that touches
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
    "Merging pull requests needs the owner's approval (CLAUDE.md §6). Open or update the PR and ask.",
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
};

const MAIN = /^(?:refs\/heads\/)?(?:main|master)$/;
const PROTECTED_DIRS = /^(?:\.git|supabase|supabase\/migrations|docs|src|eval|scripts|\.claude)$/;
const MODEL_HOSTS =
  /\b(?:api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.mistral\.ai|api\.together\.xyz|api\.groq\.com|api\.cohere\.(?:ai|com)|api\.deepseek\.com|openrouter\.ai)\b/;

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

/** Drops leading env assignments and wrappers (sudo, npx, command, time). */
function program(tokens) {
  let i = 0;
  while (
    i < tokens.length &&
    (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i]) ||
      ["sudo", "command", "time", "exec", "nohup"].includes(tokens[i]))
  )
    i++;
  if (tokens[i] === "npx" || tokens[i] === "bunx") i++;
  else if (tokens[i] === "npm" && tokens[i + 1] === "exec") i += 2;
  while (i < tokens.length && tokens[i].startsWith("-") && tokens[i - 1] === "npx") i++;
  return tokens.slice(i);
}

const shortFlags = (args) => args.filter((a) => /^-[A-Za-z]+$/.test(a)).join("");
const hasLong = (args, ...names) =>
  args.some((a) => names.some((n) => a === n || a.startsWith(`${n}=`)));

/** Arguments after the git subcommand, skipping global options like -C dir. */
function gitSub(tokens) {
  let i = 1;
  while (i < tokens.length && tokens[i].startsWith("-"))
    i += ["-C", "-c", "--git-dir", "--work-tree"].includes(tokens[i]) ? 2 : 1;
  return { sub: tokens[i], args: tokens.slice(i + 1) };
}

function checkGit(args, sub, ctx) {
  if (sub === "push") {
    const flags = shortFlags(args);
    if (hasLong(args, "--mirror", "--all")) return "push-to-main";
    if (hasLong(args, "--force") || /f/.test(flags) || args.some((a) => /^\+/.test(a)))
      return "force-push";
    if (hasLong(args, "--no-verify")) return "skip-hooks";
    const positional = args.filter((a) => !a.startsWith("-"));
    const refspecs = positional.slice(1);
    for (const r of refspecs) {
      const dst = r.includes(":") ? r.split(":").pop() : r;
      if (MAIN.test(dst)) return "push-to-main";
      if ((dst === "HEAD" || dst === "@") && MAIN.test(ctx.currentBranch ?? ""))
        return "push-to-main";
    }
    if (refspecs.length === 0 && MAIN.test(ctx.currentBranch ?? "")) return "push-to-main";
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
function checkSimple(tokens, ctx) {
  const t = program(tokens.filter((x) => !/^\d*[<>]/.test(x)));
  const [cmd, ...args] = t;
  if (!cmd) return null;
  if (cmd === "git") {
    const { sub, args: gargs } = gitSub(t);
    return checkGit(gargs, sub, ctx);
  }
  if (cmd === "gh") {
    if (args[0] === "pr" && args[1] === "merge") return "merge";
    if (args[0] === "api" && args.some((a) => /\/pulls\/\d+\/merge\b|\/auto_merge\b/.test(a)))
      return "merge";
    return null;
  }
  if (cmd === "supabase") {
    const sub = args
      .filter((a) => !a.startsWith("-"))
      .slice(0, 2)
      .join(" ");
    if (
      /^(?:link|db push|functions deploy|secrets set|projects (?:create|delete)|branches (?:create|delete))/.test(
        sub,
      )
    )
      return "hosted-supabase";
    if (hasLong(args, "--linked", "--project-ref", "--db-url")) return "hosted-supabase";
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
  if (["curl", "wget", "http", "xh"].includes(cmd) && args.some((a) => MODEL_HOSTS.test(a)))
    return "paid-model-api";
  if ((cmd === "npm" && args[0] === "publish") || (cmd === "twine" && args[0] === "upload"))
    return "publish-package";
  return null;
}

const ASK = new Set(["paid-model-api", "publish-package"]);

/**
 * @param {string} command
 * @param {CommandContext} [ctx]
 * @returns {CommandVerdict | null}
 */
export function checkCommand(command, ctx = {}) {
  let branch = ctx.currentBranch ?? null;
  let ask = null;
  for (const simple of splitCommands(command)) {
    const tokens = tokenize(simple);
    const rule = checkSimple(tokens, { ...ctx, currentBranch: branch });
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
