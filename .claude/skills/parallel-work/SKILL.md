---
name: parallel-work
description: How to split EIE work across subagents and isolated git worktrees, run independent tasks in parallel, have agents review each other, and integrate results safely. Use when a task has independent parts, needs an independent check, or is large enough to delegate.
---

# Delegation, parallel work and integration

## When to delegate

- **Independent verification**: a different agent checks what one produced
  (subject validators re-solve without the key; `code-reviewer` reviews a diff
  it did not write). This is the main reason to delegate.
- **Independent parts**: work that touches different files and can be tested on
  its own (e.g. a migration + its pgTAP tests vs. a UI page).
- **Wide reading**: research across many sources or files, where only the
  conclusion matters.

Do not delegate small edits, or work whose parts edit the same files.

## Agents in this project (`.claude/agents/`)

| Need | Agent | Writes code? |
|---|---|---|
| Official sources, syllabi, licensing facts | `edu-researcher` | no |
| Re-solve / check items by subject | `physics-validator`, `chemistry-validator`, `maths-validator`, `biology-validator` | no |
| Batch mechanical key checks | `answer-key-auditor` | no |
| Syllabus maps and mappings vs sources | `curriculum-auditor` | no |
| Blind chapter/difficulty labels | `question-classifier` | no |
| Run evaluations, write results | `benchmark-evaluator` | reports only |
| RLS, migrations, secrets | `db-security-auditor` | no |
| E2E, accessibility, student journeys | `e2e-tester` | tests only |
| Fresh-eyes diff review | `code-reviewer` | no |

Validators and auditors are read-only by design: they report findings; the
main session (or the author) fixes them, then asks for a re-check.

## Protocol

1. Give each agent a self-contained brief: goal, exact inputs (files, item
   codes, base branch), what not to look at (e.g. the key, for blind solves),
   and the output format below.
2. Run independent agents in parallel (several Agent calls in one message).
3. Agents return: `verdict`, `findings` (each with evidence and file:line or
   item code), `confidence`, `not checked`.
4. Integrate: resolve disagreements with evidence (computation, the cited
   source), never by majority vote or by the most confident tone. Record
   unresolved disagreements as open findings.
5. Re-run the relevant checks after fixes (`npm run check:quick`).

## Isolated worktrees

- Claude Code: `claude --worktree <name>` (creates `.claude/worktrees/<name>`
  on its own branch; `.worktreeinclude` copies `.env.local`). Agents can run with
  `isolation: worktree` for code changes that must not collide.
- In a new worktree run `npm ci` first (the SessionStart hook reminds you).
- The local Supabase stack (Docker, fixed ports) is shared by all worktrees:
  run DB-dependent tests from one worktree at a time.
- Each worktree's branch gets its own PR (stack on the branch it depends on).
