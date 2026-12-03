# Claude Code engineering environment

Status: **Implemented** (2026-12-02); guardrail and hook tests run in CI
(`.github/workflows/guardrails.yml`). Proposed as ADR-025.

This is how AI engineers (Claude Code sessions and their subagents) work in
this repository without the owner re-explaining procedures. It follows the
official Claude Code documentation (code.claude.com/docs: skills, subagents,
hooks, settings, worktrees) as of 2026-12-02.

| Layer | Holds | Where |
|---|---|---|
| Persistent rules | What must always be true | `CLAUDE.md` |
| Procedures | How to do a recurring kind of task | `.claude/skills/<name>/SKILL.md` |
| Independent roles | Work that benefits from a separate context or a second opinion | `.claude/agents/<name>.md` |
| Deterministic guardrails | Checks that must not depend on the model remembering | `.claude/settings.json` hooks → `.claude/hooks/` → `scripts/guardrails/` |
| Automation | Gates, data validation, DB lifecycle, evaluation tools | `scripts/dev/`, npm scripts, CI |

## 1. Hooks (`.claude/settings.json`)

All hooks are Node scripts (no extra dependencies). The rules live in
`scripts/guardrails/*.mjs` so CI runs the same code; tests:
`npm run guardrails:test`.

| Event | Script | Does |
|---|---|---|
| SessionStart | `session-start.mjs` | Tells Claude the branch, and whether `node_modules` / `.env.local` are missing (new worktrees) |
| PreToolUse `Bash` | `pre-bash.mjs` → `commands.mjs` | **Denies**: direct PR merges (`gh pr merge`, merge/auto-merge API; merges go only through `scripts/dev/merge-pr.mjs`, which checks the owner's standing merge conditions), pushes to `main`, force pushes (except `--force-with-lease`), `--no-verify`, hosted Supabase (`link`, `db push`, `--linked`, `--project-ref`, `--db-url`), deploys (Vercel and others), cloud/GPU instance creation, `rm -r` / `find -delete` of the repo, a parent of it, `.git`, migrations, docs, src, eval or scripts, `git clean -x` (dry runs allowed), reading `.env*` files (except `.env.example`) or key files with any command, including globs and input redirects; commands whose program name is built by command substitution; `psql`/`pg_dump`/`curl` and similar against `*.supabase.co`/`supabase.com`. Wrappers (`sudo`, `env`, `timeout`, `xargs`, `nice`), paths (`/usr/bin/git`), `bash -c`/`eval` and package runners (`npx pkg@ver`, `npm exec`, `pnpm`/`yarn dlx`) are unwrapped before checking. Shell writes (`>`, `tee`, `sed -i`, `cp`/`mv`) get the same path rules as Edit/Write. Commands are split into simple commands and tokenised with quotes removed, so commit messages and grep patterns do not trigger rules; a bare `git push` is judged against the current branch (and a `git checkout main` earlier in the same line). **Asks**: calls to hosted model APIs (cost, any letter case, also from `node -e`/`python -c`), `npm publish`, piping text into a shell, pushes from another directory (`cd`, `git -C`), recursive deletes inside protected directories, and edits of the guardrails themselves |
| PreToolUse `Edit\|Write\|MultiEdit\|NotebookEdit` | `pre-write.mjs` → `files.mjs`, `secrets.mjs` | **Denies**: content that looks like a secret (rule named, value never echoed); `.env` files other than `.env.example`/`.env.local`, keys, model weights; `eval/**/private/**` and `*.private.*` (real benchmark material stays in the owner's private repo); hand edits of generated files (`questions.sql`, `curriculum.sql`, `database.types.ts`, `package-lock.json`); badly named migrations; edits of migrations already on `main` |
| PostToolUse `Edit\|Write\|MultiEdit` | `post-format.mjs` | Formats the written file with Prettier (Ruff for `eval/` Python); reports syntax errors back to Claude |
| Stop | `stop-check.mjs` | Before finishing, scans uncommitted files for secrets and enforces the mechanical doc duties (migration → `DATABASE_SCHEMA.md` + pgTAP test; dependency change → `DECISIONS.md`). Blocks once, never loops |

Permissions in the same file pre-approve routine read/test commands and deny
the same dangerous commands as a second layer. Resetting or stopping the local
database (`db-local.sh reset|fresh|stop`) is not pre-approved, so it prompts.
Hook files resolve the repository from the file being written, so files in
other worktrees get that worktree's rules. The applied-migration check uses the
local `origin/main`; fetch it to keep the check current (CI always does).

**Limits.** Pattern matching catches honest mistakes; it is not a security
boundary (e.g. a command built at runtime can evade it). The real controls
remain: branch protection, the owner merging, no production credentials in
any environment Claude uses, and CI.

## 2. Skills (`.claude/skills/`)

Claude loads a skill when its description matches the task; a person can
also type `/<name>`.

| Skill | Use for |
|---|---|
| `eie-architecture` | Where code goes, patterns, status words, docs, gates |
| `backend-api` | Service + Zod + route handler + tests recipe |
| `supabase-security` | Migrations, RLS, pgTAP, local DB lifecycle |
| `frontend-experience` | Pages, accessibility, honest states, ads rules, Playwright |
| `content-ingestion` | Rights gate, provenance, extraction, intake |
| `curriculum-mapping` | Syllabus maps, topic codes, explicit cross-track mapping |
| `question-authoring` | Writing/generating questions and their validation gates |
| `answer-verification` | Computational verification with the engine |
| `question-classification` | Chapter/difficulty classification and held-out discipline |
| `benchmark-evaluation` | EIE-Bench items, harness and engine evaluation, honest reporting |
| `educational-qa` | Accuracy and quality checklist for student-visible content |
| `performance` | Measure-first optimisation, caching, no unmeasured capacity claims |
| `eie-review` | Security audit and code-review checklist |
| `release-readiness` | Full gate, regression comparison, readiness report, PR checklist |
| `parallel-work` | When and how to delegate, run in parallel, integrate, use worktrees |

## 3. Subagents (`.claude/agents/`)

Designed around **independence** (a checker that did not produce the work)
rather than one agent per topic. Validators and auditors are told to stay read-only (they have Bash, so this is an instruction, not a permission boundary; the hooks still apply); they
return findings in a fixed format and the main session integrates and fixes.

| Agent | Role | Preloaded skills |
|---|---|---|
| `edu-researcher` | Official sources, patterns, open licences, publisher licensing, with citations | content-ingestion, curriculum-mapping |
| `physics-validator`, `chemistry-validator`, `maths-validator`, `biology-validator` | Blind re-solve and subject checks per item | answer-verification (+ educational-qa for biology) |
| `answer-key-auditor` | Batch mechanical key checks; routes items to subject validators | answer-verification, question-authoring |
| `curriculum-auditor` | Maps and mappings vs the cited official documents | curriculum-mapping |
| `question-classifier` | Blind chapter/difficulty labels; unseen held-out sets | question-classification, curriculum-mapping |
| `benchmark-evaluator` | Runs evaluations (mock/replay only), writes reports | benchmark-evaluation, release-readiness |
| `db-security-auditor` | RLS, functions, secrets, exam integrity | supabase-security, eie-review |
| `e2e-tester` | Student journeys, accessibility, no-ads and key-hiding checks; edits `e2e/` only | frontend-experience |
| `code-reviewer` | Fresh-eyes diff review | eie-review, eie-architecture |

All use `model: inherit` so no agent silently picks a more expensive model.

## 4. Scripts and commands

| Command | What |
|---|---|
| `npm run check:quick` | Guardrails, config, data validation, question-seed drift, typecheck, lint, format, unit tests → `reports/release-check-*.md` |
| `npm run check:full` | Quick + build, eval harness, DB lint, pgTAP, type drift, integration, engine eval vs baseline, E2E; each prerequisite missing → SKIPPED with the reason, never PASS |
| `npm run guardrails` | Changed-file checks vs `origin/main` + Claude config validation |
| `npm run data:validate` | Question fixtures (schema, recomputed keys, no official claims), syllabus maps, eval fixtures |
| `npm run db:fresh` / `db:status` | `scripts/dev/db-local.sh`: local-only stack start, reset, pgTAP, types, `.env.local`; refuses non-local URLs |
| `npm run eval:harness` | `scripts/dev/eval-env.sh`: Python 3.12 venv from `eval/requirements.lock` + the eval CI checks |
| `npm run eval:engine` | Engine evaluation compared with `eval/engine/results/latest.json`; fails on regression |
| `node scripts/dev/verify-answer.ts '<json>'` | Check a key/solution/answers with the engine |
| `node scripts/dev/eval-compare.mjs a.json b.json` | Metric-by-metric regression comparison |

## 5. Parallel development

- `claude --worktree <name>` gives a session its own checkout and branch under
  `.claude/worktrees/` (git-ignored); `.worktreeinclude` copies `.env.local`.
  Agents that change code can run with `isolation: worktree`.
- Run `npm ci` in a new worktree. The local Supabase stack is shared (Docker,
  fixed ports), so DB-dependent tests run from one worktree at a time.

## 6. CI

`guardrails.yml` (every PR, ~1 minute, no `npm ci`): hook tests, config
validation, changed-file checks against the PR base. `app.yml` gained
`npm run data:validate`. Standard GitHub-hosted runners only, ₹0.

## 7. Extending

- New recurring procedure → a skill (keep `SKILL.md` under 500 lines; put
  detail in supporting files). New independent role → an agent with the
  narrowest tools that work. New must-never-happen rule → a guardrail in
  `scripts/guardrails/` with a test, wired through a hook.
- `npm run guardrails` validates names, frontmatter, links, tools and preloaded
  skills; CI fails on a broken skill or agent.
