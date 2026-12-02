/**
 * Shell-command guardrails for Claude Code (PreToolUse hook on Bash).
 *
 * These encode CLAUDE.md §6 and the owner's standing rules as deterministic
 * checks: no merges, no pushes to main, no force pushes, nothing that touches
 * a hosted Supabase project or deploys, no paid model APIs or GPUs without
 * approval, no destructive deletes. "deny" blocks; "ask" asks the person.
 *
 * Prefix-style matching is a guardrail, not a security boundary: it catches
 * honest mistakes, and CI plus branch protection remain the real controls.
 */

/** @typedef {{ decision: "deny" | "ask", rule: string, reason: string }} CommandVerdict */

/** @type {{ decision: "deny" | "ask", rule: string, test: (c: string) => boolean, reason: string }[]} */
const RULES = [
  {
    decision: "deny",
    rule: "merge",
    test: (c) =>
      /\bgh\s+pr\s+merge\b/.test(c) ||
      /\bgh\s+api\b[^\n]*\/pulls\/\d+\/merge\b/.test(c) ||
      /\bgh\s+api\b[^\n]*\/auto_merge\b/.test(c),
    reason:
      "Merging pull requests needs the owner's approval (CLAUDE.md §6). Open or update the PR and ask.",
  },
  {
    decision: "deny",
    rule: "push-to-main",
    test: (c) =>
      /\bgit\b[^\n;&|]*\bpush\b[^\n;&|]*(?:\s|:|\+)(?:refs\/heads\/)?(?:main|master)(?=\s|$|;|&|\|)/.test(
        c,
      ),
    reason: "Never push to main directly (CLAUDE.md §7). Push your feature branch and open a PR.",
  },
  {
    decision: "deny",
    rule: "force-push",
    test: (c) =>
      /\bgit\b[^\n;&|]*\bpush\b/.test(c) &&
      (/\s--force(?!-with-lease|-if-includes)(?=\s|$|=)/.test(c) ||
        /\spush\b[^\n;&|]*\s-[a-zA-Z]*f[a-zA-Z]*(?=\s|$)/.test(c) ||
        /\spush\b[^\n;&|]*\s\+[\w/.-]+/.test(c)),
    reason:
      "Force pushes can destroy history. Use --force-with-lease only on your own branch, or merge instead.",
  },
  {
    decision: "deny",
    rule: "skip-hooks",
    test: (c) =>
      /\bgit\b[^\n;&|]*\b(?:commit|push|merge)\b[^\n;&|]*\s(?:--no-verify|-n\b)/.test(c) &&
      !/\bgit\s+push\b[^\n]*\s-n\b/.test(c),
    reason: "Do not bypass git hooks; fix what they report.",
  },
  {
    decision: "deny",
    rule: "hosted-supabase",
    test: (c) =>
      /\bsupabase\s+(?:link|db\s+push|functions\s+deploy|secrets\s+set|projects\s+(?:create|delete)|branches\s+(?:create|delete))\b/.test(
        c,
      ) ||
      /\bsupabase\b[^\n;&|]*\s--(?:linked|project-ref)\b/.test(c) ||
      /\bsupabase\b[^\n;&|]*\s--db-url\b/.test(c),
    reason:
      "This touches a hosted Supabase project. Only the local stack is used without approval; production changes need the owner (CLAUDE.md §6).",
  },
  {
    decision: "deny",
    rule: "deploy",
    test: (c) =>
      /(?:^|[\s;&|(])(?:npx\s+)?vercel(?:\s|$)/.test(c) ||
      /\bnetlify\s+deploy\b/.test(c) ||
      /\bfly\s+deploy\b/.test(c),
    reason: "Deployments need the owner's approval (CLAUDE.md §6).",
  },
  {
    decision: "deny",
    rule: "gpu-or-cloud-compute",
    test: (c) =>
      /\bgcloud\s+compute\s+instances\s+create\b/.test(c) ||
      /\baws\s+ec2\s+run-instances\b/.test(c) ||
      /\baz\s+vm\s+create\b/.test(c) ||
      /\bgcloud\s+(?:ai|ml-engine)\b[^\n]*\b(?:create|deploy|submit)\b/.test(c),
    reason:
      "Starting cloud or GPU instances costs money and needs the owner's approval (CLAUDE.md §6, ₹0 limit).",
  },
  {
    decision: "deny",
    rule: "destructive-delete",
    test: (c) =>
      /\brm\s+(?:-[a-zA-Z]*[rR][a-zA-Z]*\s+(?:-[a-zA-Z]+\s+)*)(?:\/|~|\$HOME|\.|\.\.|\*|\.git|supabase\/migrations|docs|src)\/?(?=\s|$|;|&|\|)/.test(
        c,
      ) || /\bgit\s+clean\b[^\n;&|]*-[a-zA-Z]*x/.test(c),
    reason:
      "This deletes the repository, its history, migrations or ignored local files (.env.local). Delete specific files instead.",
  },
  {
    decision: "deny",
    rule: "read-secrets",
    test: (c) =>
      /\b(?:cat|less|more|head|tail|bat|grep|sed|awk|cp|scp|curl)\b[^\n;&|]*(?:^|\s|\/)(?:supabase\/)?\.env(?=\s|$|;|&|\|)/.test(
        c,
      ) || /\b(?:cat|less|more|head|tail|bat|cp)\b[^\n;&|]*\.(?:pem|p12|key)\b/.test(c),
    reason:
      "Do not read or copy secret files. Use .env.example for names and ask the owner for values.",
  },
  {
    decision: "ask",
    rule: "paid-model-api",
    test: (c) =>
      /\b(?:curl|wget|http|xh)\b[^\n]*\b(?:api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.mistral\.ai|api\.together\.xyz|api\.groq\.com|api\.cohere\.(?:ai|com)|api\.deepseek\.com|openrouter\.ai)\b/.test(
        c,
      ),
    reason:
      "This calls a hosted model API, which can cost money. Paid API usage needs the owner's approval (₹0 limit). Use the mock providers in eval/ instead.",
  },
  {
    decision: "ask",
    rule: "publish-package",
    test: (c) => /\bnpm\s+publish\b/.test(c) || /\btwine\s+upload\b/.test(c),
    reason: "Publishing a package is an external, irreversible action.",
  },
];

/**
 * @param {string} command
 * @returns {CommandVerdict | null}
 */
export function checkCommand(command) {
  const c = command.replace(/\\\n/g, " ");
  // A deny anywhere wins over an ask.
  let ask = null;
  for (const r of RULES) {
    if (!r.test(c)) continue;
    if (r.decision === "deny") return { decision: "deny", rule: r.rule, reason: r.reason };
    ask ??= { decision: "ask", rule: r.rule, reason: r.reason };
  }
  return ask;
}
