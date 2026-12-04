# Owner decisions pending (2026-12-04)

None of these is accepted. Nothing that depends on them is implemented
until the owner approves it in writing (owner, 2026-12-04). Each document
gives the options, a recommendation and the consequences; the owner
decides.

| # | Decision | Document | Recommendation in one line | Blocks |
|---|---|---|---|---|
| 1 | ADR-029: symbolic algebra library | `docs/phase1/PHASE1_CLOSURE.md` §B.1, `docs/DECISIONS.md` ADR-029 | Keep the conditional approach: in-house first; nerdamer-prime only as a gated fallback, after a fresh 200+ problem comparison on a human-reviewed set, and only when calculus beyond derivatives is in scope | Calculus coverage only |
| 2 | Knowledge Layer licence, and the 52 constants and atomic weights | `KNOWLEDGE_LICENCE.md` | Activate the licence for exactly the five approved uses after two independent reviews, remove AI retrieval and model evaluation everywhere, gate effective uses on approved status; treat CODATA and IUPAC values as public factual data, separately decided | Release; reviewer first round for the 52 |
| 3 | EIE-01 parsing conventions (14) | `EIE-01_CONVENTIONS.md` | Text rule (P1) throughout, with the per-question options marked A | The EIE-01 gate and the next blind set |
| 4 | G-2: hosted-model processing of owner content | `docs/phase1/PHASE1_CLOSURE.md` §B.4 | Keep pending; no model is needed by anything proposed | AI tutor, model evaluation |
| 5 | ADR-032 and the answer-verification policy | `VERIFICATION_ARCHITECTURE.md` | Accept, extend clearance to every formula, clear a formula by set gate plus exposure (option B) | Release only |

Supporting documents:

- Reviewer workload and the statistics behind the 1 % gate:
  `docs/reviewers/WORKLOAD.md` (includes one further owner choice: whether
  the gate applies per track, and whether to adopt the sealed-run order).
- End-to-end integration design (document only):
  `docs/architecture/ENGINE_INTEGRATION.md`.
