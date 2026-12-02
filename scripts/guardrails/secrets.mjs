/**
 * Secret detection shared by the Claude Code hooks and CI (CLAUDE.md §5.8:
 * no secrets in git). Node built-ins only, so it runs before `npm ci`.
 *
 * A finding names the rule and the line number, never the secret itself, so
 * logs and hook messages do not leak what they caught.
 */

/** @typedef {{ rule: string, line: number }} SecretFinding */

/** @type {{ rule: string, re: RegExp }[]} */
const PATTERNS = [
  {
    rule: "private key block",
    re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
  },
  { rule: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { rule: "OpenAI-style API key", re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9]{32,}/ },
  { rule: "AWS access key id", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { rule: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { rule: "Google OAuth client secret", re: /\bGOCSPX-[A-Za-z0-9_-]{20,}/ },
  { rule: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { rule: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}/ },
  { rule: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  {
    // An assignment with a non-empty, non-placeholder value.
    rule: "service-role key assignment",
    re: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["']?(?!["']|\s|$|<|\$\{|process\.env|your-|xxx)[A-Za-z0-9._-]{20,}/,
  },
];

const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

/** A JWT whose payload says role=service_role bypasses RLS: always a secret. */
function serviceRoleJwt(line) {
  for (const m of line.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
      if (payload && payload.role === "service_role") return true;
    } catch {
      // Not a decodable JWT payload; ignore.
    }
  }
  return false;
}

/**
 * @param {string} text
 * @returns {SecretFinding[]}
 */
export function findSecrets(text) {
  /** @type {SecretFinding[]} */
  const findings = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes("secret-scan: allow")) return;
    for (const { rule, re } of PATTERNS) {
      if (re.test(line)) findings.push({ rule, line: i + 1 });
    }
    if (serviceRoleJwt(line)) findings.push({ rule: "Supabase service_role JWT", line: i + 1 });
  });
  return findings;
}

/** Paths that must never be written or committed, whatever their content. */
const FORBIDDEN_PATHS = [
  {
    re: /(^|\/)\.env$/,
    why: "real environment file (use .env.local, which git ignores, or edit .env.example)",
  },
  {
    re: /(^|\/)\.env\.(?!example$|local$)[^/]+$/,
    why: "environment file other than .env.example / .env.local",
  },
  {
    re: /(^|\/)supabase\/\.env$/,
    why: "local Supabase secrets file (git-ignored; the owner fills it)",
  },
  { re: /\.(pem|p12|pfx|key)$/, why: "key or certificate file" },
  {
    re: /\.(safetensors|gguf|ckpt|pt|onnx)$/,
    why: "model weights (never committed; CLAUDE.md §5.11)",
  },
  {
    re: /(^|\/)eval\/(?:.*\/)?private\//,
    why: "private benchmark material stays in the owner's private repository",
  },
  {
    re: /\.private\.(ya?ml|json|csv|md)$/,
    why: "file marked private (private benchmark or rights records)",
  },
];

/**
 * @param {string} relPath repository-relative path with forward slashes
 * @returns {string | null} why the path is forbidden, or null
 */
export function forbiddenPath(relPath) {
  for (const { re, why } of FORBIDDEN_PATHS) if (re.test(relPath)) return why;
  return null;
}
