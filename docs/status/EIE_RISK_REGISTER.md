# EIE Risk Register

**Date:** 2026-12-09, `main` at `a45146f`. Companion to
`EIE_MASTER_STATUS_REPORT.md`.

Severity: **Critical** (blocks the product's purpose or would harm
students if ignored), **High** (likely to cause serious rework, legal or
security exposure), **Medium** (slows work or misleads), **Low** (watch).
Because nothing is hosted and no real user exists, security severities are
rated for the moment real users would arrive.

## 1. Top risks in order

| ID | Risk | Severity | Evidence | Mitigation |
|---|---|---|---|---|
| E-1 | No independent human reviewers: no gate can be met, no content approved, no path to students | **Critical** | `knowledge/reviewers.yaml` empty; 0 approved entries; 0 reviewed questions | Owner chooses reviewer route; start with one subject (roadmap Stage V) |
| E-2 | Engine correctness on real questions unknown; "verified" has accepted wrong readings | **Critical** for any student release | Seven review rounds found new wrongly verified answers; current versions never held-out measured | Keep engine out of student paths; ADR-032; first human-reviewed run |
| L-1 | Official exam text cannot be reused without permission (NTA requires prior permission; JEE Adv, NIFT, HBCSE all rights reserved; CBSE silent) | **High** | `EXAM_SOURCE_REGISTRY.md` §4 | Original questions only (owner decision B3); legal review CA-2 before any official text |
| G-1 | Code depends on fourteen Proposed ADRs | **High** | `EIE_OPEN_DECISIONS.md` §3 | Owner batch review |
| S-1 | No staff MFA | **High** (before real users) | ADR-003 requires it; TOTP disabled in config; no `aal2` check | Enable TOTP (free on Supabase) and require `aal2` for staff |
| S-2 | No DPDP consent, export, deletion; most students are minors | **High** (before real users) | Security review §8, §9 | Legal advice; consent flow; data minimisation (date of birth) |

## 2. Security and operational

| ID | Risk | Severity | Evidence | Mitigation |
|---|---|---|---|---|
| S-1 | No staff MFA | High | above | above |
| S-2 | No minors' consent or DPDP rights flows | High | above | above |
| S-3 | Service-role writes bypass the publication-review trigger and are not audited | High (before real users) | Security review §6, §7; triggers fire only when `auth.uid()` is set | Refuse service-role publishing except synthetic fixtures; audit service-role writes (roadmap C2) |
| S-4 | Question approvals not bound to the exact version | Medium | Security review §6; paused PF-5 slice 2 | Roadmap C2 |
| S-5 | Owner exclusion list empty, so "owner does not count" is a no-op for intake | Medium | `PROGRESS.md` PF-4 | Roadmap C3 |
| S-6 | No app-level rate limiting | Medium | `SECURITY.md` §11 | Before real users |
| S-7 | No password recovery flow | Medium | No reset code in `src/` | Before real users |
| S-8 | No Content-Security-Policy header | Medium | `next.config.ts` sets four other headers only | Nonce-based CSP before hosting |
| S-9 | No virus scanning for uploads | Medium (staff-only uploads) | Security review §5 | Decide a free option or a cost decision before hosted uploads |
| S-10 | Aggregate differencing can reveal one student's activity | Low–Medium | ADR-034 residual risk | Snapshot or noisy aggregates before real users |
| S-11 | `/api/v1/engine/classify` open to any signed-in account | Low | Route requires sign-in only; output marked advisory | Restrict to staff when the engine service lands |
| S-12 | `secure_password_change: false` (no re-authentication to change password) | Low | `supabase/config.jsonc` | Turn on with the hosted Auth checklist |
| S-13 | Audit log has no retention rule and keeps UUIDs after deletion | Medium | Security review §7, §8 | Owner retention decision after legal advice |
| O-1 | No hosted environment, backups or tested restore | High (before real users) | Security review §10 | Plan, region and recovery objectives (owner, cost) |
| O-2 | No branch protection (free private plan); merges guarded by script, hooks and CI only | Medium | `PHASE1_APPROVAL.md` §8 | Accept, or paid plan (owner) |
| O-3 | No capacity evidence; 2,000 concurrent is an objective only | Medium (before launch) | `TESTING.md` §5 | Load test before any capacity claim |

**Immediate defects:** none that affect a real person today (no hosted
system, no real accounts). S-1 to S-8 become defects the day real users
arrive.

## 3. Educational reliability

| ID | Risk | Severity | Evidence | Mitigation |
|---|---|---|---|---|
| E-1 | No reviewers | Critical | above | above |
| E-2 | Engine correctness unknown | Critical | above | above |
| E-3 | "Verified" means two different things (older answer-key check vs EIE-04), and neither means "correct" | High | `engine/verify.ts` vs `engine/verifier/`; E2E test name "see the verified answer" | One term per meaning (roadmap C5); "release verified" policy (ADR-032) |
| E-4 | All evaluation sets are agent-written; ten blind/held-out sets spent on earlier versions | High | `eval/engine/`, spent-set list | Human-reviewed sets; one frozen run per version |
| E-5 | Draft syllabus maps never confirmed; JEE Advanced unmapped | High | Seeded as draft since 2026-12-02 | Owner confirmation (curriculum management UI would help) |
| E-6 | Weakness thresholds provisional; recall target missed on synthetic students | Medium | ADR-024, M6 evaluation | Recalibrate on real data before showing confirmed weaknesses widely |
| E-7 | Solver answers wrongly in places where it used to abstain (P1-M8 known gaps) | Medium | `P1-M8_REPORT.md` | Measure first; not shown to students |
| E-8 | Coverage narrow (single-chain numerical) | Medium | Phase 1 closure A.5 | Targeted after measurement |
| E-9 | 36 synthetic fixtures are the only questions; 2 have unverified keys | Medium | `data:validate` | Reviewed content via the editor |

## 4. Licensing and content

| ID | Risk | Severity | Evidence | Mitigation |
|---|---|---|---|---|
| L-1 | No reusable official question text | High | above | above |
| L-2 | Knowledge Layer licence undecided; registry and code differ from the owner's scope in five ways (L1–L5) | High | `decisions/KNOWLEDGE_LICENCE.md` §2 | Owner approves final wording; code change with tests |
| L-3 | Constants and atomic weights have no licence recorded | Medium | same, §4 | Separate decision |
| L-4 | Coaching keys disagree with official keys in places | Medium | 48/48, 52/54, 176/180, 178/180 | Rule: coaching keys never override official keys (in place) |
| L-5 | A staff member could register a file under the wrong source, or paraphrase stored text | Medium | Phase 1 closure A.7 | Human review in intake; second-person verification of provenance |
| L-6 | Reviewer agreement template not lawyer-reviewed | Medium | `reviewers/AGREEMENT_TEMPLATE.md` | Legal review (cost decision) before reviewers sign |
| L-7 | Owner-authored licence lists `ai_retrieval` and `model_evaluation`; the 2026-12-04 EIE-authored scope excludes them | Low | `content/registry/sources.yaml` | Owner confirms intended difference |

## 5. Architecture and technical debt

| ID | Risk | Severity | Evidence | Mitigation |
|---|---|---|---|---|
| T-1 | Two engine generations coexist (2026-12-02 core and Phase 1 engines) with overlapping roles (classification, symbolic checks, verification) | Medium–High | `src/server/engine/` | Retire or rename overlaps (C5); one engine service (I1) |
| T-2 | Four review mechanisms (KL, question publication, intake, evaluation store), a fifth drafted | Medium–High | §2.13 of `EIE_CURRENT_ARCHITECTURE.md` | One approval model (C4) |
| T-3 | Engine regression baseline stale since 2026-12-02; `eval:engine` always fails, so it cannot catch regressions | Medium | `check:full` 2026-12-09: 73 "regressions", 62 spent-blind sections, 11 drops on tuning fixtures | Roadmap C1 |
| T-4 | Engine does not read exam configurations; tracks hard-coded in `QR_TRACKS` | Medium | `qr/types.ts` | Roadmap C8 |
| T-5 | Intake and question bank not connected; parsing/classification not applied to ingested material | Medium | §2.8 | Roadmap I3 |
| T-6 | Extraction runs in the request path; no worker; OCR not in the app | Medium | PF-4 notes | Worker design (ADR-008 for `workers/` still not approved) |
| T-7 | Timing-sensitive unit test (5 s limit) timed out under load | Low | `complexity.test.ts` "meets the gate only on a full-size set" at 6.1 s | Raise its timeout or shrink the bootstrap in tests |
| T-8 | Documentation volume (~760 KB) and drift | Medium | Corrections in this PR | Roadmap C6 |
| T-9 | `pgvector` named in ADR-002 but not enabled; retrieval design untested | Low | Migrations | Only when retrieval is scheduled |
| T-10 | Paused PF-5 commit on a working branch with a failing DB test | Low | Platform thread | Finish in C2 or discard |

## 6. Dependencies that could block future development

| Dependency | Blocks | Owner of the next step |
|---|---|---|
| Independent reviewers (volunteers at ₹0, or spending) | All gates, all approvals | Owner |
| Knowledge Layer licence wording | Any effective use of KL entries; KL promotion from intake | Owner |
| Syllabus confirmation | Placement, "not taught", curriculum shown as authoritative | Owner |
| Legal review (CA-2, DPDP) | Official text; real users | Owner (likely cost) |
| G-2 | AI tutor, model evaluation, retrieval by models | Owner |
| Hosted plan decision | Any real user, backups | Owner (cost) |
| Google OAuth client | Google sign-in | Owner |
| Supabase local stack in CI and containers (Docker Hub pulls) | Database tests | Engineering (works with the `docker.io` registry override) |
