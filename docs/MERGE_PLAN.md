# Foundation merge plan (prepared 2026-12-03, not executed)

Nothing here is merged until the owner explicitly approves the final merge
operation. Full report: the "EIE foundation merge-readiness report" doc.

## What PR #14 contains

PR #14 (`claude/project-thread-4yro22-m8`) now targets `main`. Every head
commit of PRs #6–#13 is an ancestor of it (`git merge-base --is-ancestor`):

| PR | Head commit | Ancestor of #14 |
|---|---|---|
| #6 M1 foundation | b8e214d | yes |
| #7 M2 curriculum | 226e147 | yes |
| #8 M3 engine and question bank | d833398 | yes |
| #9 M5 practice and exams | f79eb36 | yes |
| #10 M6 analytics | 07d5b86 | yes |
| #11 M7 evaluation | a47208b | yes |
| #12 Claude Code environment | becc392 | yes |
| #13 knowledge infrastructure | 95e4226 | yes |

Of the 234 files those PRs touch, 185 are byte-identical in #14 and none is
missing. The other 49 differ only through named stabilisation commits or the
#12/#13 merge (ADR-025 renumbered to ADR-026 in four comments and docs).

## Migrations, in the order they apply

1. `20261202100000_identity_foundation.sql` (#6)
2. `20261202120000_curriculum.sql` (#7)
3. `20261202140000_question_bank.sql` (#8)
4. `20261202160000_attempts.sql` (#9)
5. `20261202180000_analytics.sql` (#10)
6. `20261202200000_knowledge_sources.sql` (#13)
7. `20261202220000_rights_hardening.sql` (#14)
8. `20261202230000_exam_integrity.sql` (#14)
9. `20261202240000_publication_review.sql` (#14)
10. `20261202250000_source_visibility.sql` (#14)

`main` has no migrations yet, and no hosted database has had any applied.

## Plan

1. Owner approves: merge PR #14 into `main` with a merge commit (keeps the
   reviewed commit history). PRs #6–#13 are then closed as included in #14.
2. Merge `main` into PR #5's branch using the prepared resolution
   (`claude/project-thread-4yro22-pr5-prep`: both sides of PROGRESS and
   DECISIONS kept), and wait for its CI.
3. Owner approves: merge PR #5 into `main`.
