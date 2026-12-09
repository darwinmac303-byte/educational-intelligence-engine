# EIE Open Decisions

**Date:** 2026-12-09. Companion to `EIE_MASTER_STATUS_REPORT.md`.

**How status was verified.** Each status below was checked against the
owner's own messages (2026-11-29 Phase 0 decisions; 2026-12-03 Phase 1
decisions and standing authorization; 2026-12-04 Stage E message;
2026-12-05 platform decisions), and then against the repository
(`docs/DECISIONS.md`, `docs/PHASE1_APPROVAL.md`, `docs/decisions/`, code).
A recommendation, a Proposed ADR, or code written as an engineering
default is **never** counted as approval.

Status words used here: **Approved** (owner accepted in writing),
**Conditionally approved** (accepted with stated conditions),
**Direction set** (owner gave a direction but did not accept the ADR),
**Pending** (no owner decision), **Implemented** (code exists; says
nothing about approval).

---

## 1. The nine decisions the owner asked about

| # | Decision | Owner status (verified) | Implementation status | What exactly is pending | Where |
|---|---|---|---|---|---|
| 1 | **ADR-029 Symbolic algebra** | **Pending; direction set.** 2026-12-03: in-house now, ≥ 200-problem comparison, library only if evaluation and verifier support it. 2026-12-04: "Preserve the conditional approach." ADR status: Proposed | In-house CAS `eie-cas/3` implemented and tested; 215-problem comparison done (in-house 188 correct / 0 wrong; nerdamer-prime 195 / 7 wrong; gated 190 / 0). **No library added** | Whether to ever adopt nerdamer-prime as a gated fallback. Recommendation: not now; revisit when calculus is in scope, after a human-reviewed comparison | `DECISIONS.md` ADR-029; `phase1/PHASE1_CLOSURE.md` B.1; `research/cas-comparison-p1m3/` |
| 2 | **Knowledge Layer licensing** | **Pending.** 2026-12-04 the owner stated the approved scope (EIE-authored content, after two independent human reviewers approve the exact version, for display, original question generation, explanations, internal computation, verification; nothing else without a separate decision) and asked for reconciliation. 2026-12-05: "Still pending … until … I explicitly approve the final wording" | **Not implemented.** Licence `eie-engineering-knowledge-v1` is `draft`; registry still lists `ai_retrieval` and `model_evaluation`; effective uses ignore status. Owner's scope is the reference | Approve the final wording, and rule on: D-L3 does the owner count as one of the two reviewers; D-L4 does Claude-drafted content count as "EIE-authored"; whether draft entries may be used inside the engine for development only | `decisions/KNOWLEDGE_LICENCE.md` |
| 3 | **Constants and atomic weights (52)** | **Pending.** Owner asked (2026-12-04) for a separate investigation | Investigation delivered; `codata-2018` and `iupac-standard-atomic-weights` have no licence recorded; 0 effective uses | How these sources are licensed and governed. Recommendation in the document: treat CODATA and IUPAC values as public factual data under a separate, explicitly recorded decision | `decisions/KNOWLEDGE_LICENCE.md` §4 |
| 4 | **EIE-01 parsing conventions (14)** | **Pending.** Owner (2026-12-04): present all 14 individually; reviewers may assess; owner decides | All 14 presented with examples, alternatives, consequences. Parser and dev set unchanged | 14 rulings plus the cross-cutting choice (P1 text rule recommended; note the Phase 1 closure had recommended P2) | `decisions/EIE-01_CONVENTIONS.md` |
| 5 | **ADR-032 Formula and answer verification** | **Pending. Not accepted** (owner, 2026-12-04: "Do not accept yet. Present the complete … architecture") | Full architecture delivered. A **restrictive** subset runs as an engineering default: `eie-04/10` never verifies graphs using the 19 P1-M8 formulas | Accept, change or reject; clearance for every formula (option B recommended); what "release verified" requires | `DECISIONS.md` ADR-032; `decisions/VERIFICATION_ARCHITECTURE.md` |
| 6 | **G-2 Model governance and AI tutor** | **Pending.** 2026-12-04 "Keep pending"; 2026-12-05 "Keep pending. Do not activate external AI models or the AI tutor" | Restrictive default enforced by absence: no gateway, no provider, no model call anywhere | Whether owner/EIE content may go to hosted models; which providers; retention and no-training terms. Recommendation: decide only when a model-dependent feature is scheduled | `phase1/PHASE1_CLOSURE.md` B.4; `AI_DATA_GOVERNANCE.md` |
| 7 | **ADR-033 Examination configuration** | **Conditionally approved** 2026-12-05 with seven conditions (versioned; full audit; role-based permissions; validation before change; separation of engine logic and exam rules; ability to disable tracks; no automatic activation) | **Implemented and tested** (PR #38): all seven conditions have code and tests. **Not built:** the engine reading configurations (separation is so far by absence, not by an interface) | Nothing for the owner now. Activating any track remains a separate owner action | `DECISIONS.md` ADR-033 |
| 8 | **CBSE Classes 8–10** | **Approved as long-term scope**, 2026-12-05: configuration architecture only; do not activate; no unverified content; keep CBSE requirements, NCERT materials and IIT Foundation distinct | Configurations may name classes 8–12 for CBSE; intake keeps the three provenance kinds distinct. The `classes` reference table has no Class 8 row; no syllabus map; no content | Activation (owner action, much later). Registry finding to note: CBSE sets **no** Class VIII Maths/Science syllabus; it prescribes the NCERT books | `DECISIONS.md` ADR-033; `EXAM_SOURCE_REGISTRY.md` §7c |
| 9 | **Security approval before real student access** | **Required; not given.** 2026-12-05: close registration now (done); complete security review before any real accounts; synthetic accounts only | Registration closed (tested). Review document written (PR #37). Blocking gaps not implemented | Five owner decisions in the review §11: staff MFA approach (now known to be free: TOTP), hosted plan/region/backups, retention periods after legal advice, parental-consent approach and DPDP legal review, who is admitted first | `security/REAL_USER_SECURITY_REVIEW.md` |

## 2. Other decisions waiting on the owner

| Decision | Status | Blocks | Where |
|---|---|---|---|
| Appoint independent reviewers and adjudicators (₹0 volunteers, or a spending decision) | Pending; `knowledge/reviewers.yaml` empty | Every release gate; every content approval | `reviewers/README.md` |
| Who writes the 600–750 held-out items (people, or an independent agent whose items humans check) | Pending | The first human-reviewed held-out set | `reviewers/WORKLOAD.md` |
| Whether the 1 % gate applies per track; whether to adopt the sealed-run order | Pending | Sample-size plan | `reviewers/WORKLOAD.md` |
| Confirm the draft syllabus maps (CBSE 2026-27, JEE Main 2027, NEET 2026) | Pending since 2026-12-02 | Placement, not-taught decisions, anything shown as "the syllabus" | `eval/syllabus/`, `docs/eval/SYLLABUS_MAPS.md` |
| JEE Advanced map | Official 2026 syllabus is now registered; map not built | JEE Advanced in any form | `EXAM_SOURCE_REGISTRY.md` |
| ADR-034 platform surfaces, permissions, student-data access | Proposed (engineering default, implemented) | Nothing immediately; governs PF-9 | `DECISIONS.md` ADR-034 |
| Google Cloud OAuth client | Not supplied | Google sign-in | `PROGRESS.md` |
| Legal review CA-2 (official papers), DPDP, reviewer agreement | Not started; costs money if a lawyer is used | Any official question text; real users; reviewer agreements | `CONTENT_ACQUISITION.md` |
| Consistency check: the active `eie-owner-authored-v1` licence (CA-5, 2026-12-02) lists `ai_retrieval` and `model_evaluation`, which the owner's 2026-12-04 wording excludes for EIE-authored content | Not a defect today (nothing uses either); worth confirming the owner intends the difference | Future retrieval or evaluation use of owner content | `content/registry/sources.yaml` |
| Product open questions from Phase 0: CBSE class scope for the product, age policy, phone OTP, language, monetisation, ads rules, retention, load-test spend | OPEN / PROPOSED, each with a resolution phase | Their phases | `PROGRESS.md` open-decisions register |

## 3. ADR register as it really stands

| ADR | Owner status | Code on `main` depends on it? |
|---|---|---|
| 001, 002, 003, 004, 012, 013 | **Accepted** 2026-11-29 | Yes |
| 030 Phase 1 architecture | **Accepted** 2026-12-03 | Yes |
| 008 Python | **Accepted for `eval/` only** 2026-12-01 | Yes (`eval/`) |
| 033 Exam configuration | **Accepted with conditions** 2026-12-05 | Yes |
| 028 Local embeddings | **Deferred** by the owner 2026-12-03 | No |
| 017 Cost verification status | Proposed, explicitly **not approved** | No |
| 029 Symbolic algebra | Proposed; direction set | In-house only |
| 032 Formula clearance | Proposed; **not accepted** 2026-12-04 | Yes (restrictive default) |
| 010 Bayesian mastery, 024 Weakness rules | Proposed | Yes (analytics) |
| 018 Eval harness, 019 EIE-Bench v1 | Proposed | Yes (`eval/`) |
| 020 Toolchain, 021 Curriculum, 022 Engine core, 023 Attempts, 025 Claude Code environment, 026 Knowledge infrastructure, 027 Classifier v3, 031 Knowledge Layer format, 034 Platform permissions | Proposed | **Yes** |
| 005, 006, 007, 009, 011, 014, 015, 016 | Proposed | Partly (005, 006 in attempts; 015 in the content pipeline) or not yet |

**Governance gap.** Fourteen Proposed ADRs (010, 018–027, 031, 032, 034)
describe code that is already on `main`. They were built under the
standing authorization as engineering defaults, which the authorization
allows, but the owner has not accepted them and the register therefore
does not say what the system is. Recommendation: the owner reviews them as
one batch, accepting, amending or rejecting each by number. Rejection of
any would mean rework, which the roadmap would then schedule.
